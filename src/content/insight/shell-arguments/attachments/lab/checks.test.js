import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { createState, run } from './engine.js';
import { scenes, LOG, PIPE, REPORT } from './scenes.js';
import { mount } from './ui.js';
import { mount as mountGit } from '../../../progressive-git/attachments/lab/ui.js';
import { config as gitFirst, solution as gitFirstSolution } from '../../../progressive-git/attachments/lab/lessons/01-first-repo.js';

const solutions = {
  'args-copy': ['cp "meeting notes.txt" copy.txt'],
  'args-glob': ["printf '<%s>\\n' *.txt"],
  'args-variable': ['cat "$file"'],
  'args-find': ['find . -name "*.txt"'],
  'streams-error': ['cat missing.txt 2> errors.txt'],
  'streams-separate': ['cat notes.txt missing.txt > result.txt 2> errors.txt'],
  'streams-pipeline': ['set -o pipefail', 'cat missing.txt | wc -l'],
  'streams-condition': ["grep -F TODO notes.txt || printf '没有待办\\n'"],
  'logs-filter': ["grep -F ' ERROR ' run.log"],
  'logs-column': [PIPE],
  'logs-count': [`${PIPE} | sort | uniq -c`],
  'logs-report': [`${REPORT} > summary.txt`],
};

for (const [id, config] of Object.entries(scenes)) {
  test(`${id}: an executable solution satisfies the task with correct state`, () => {
    const state = createState(config.files);
    let result;
    for (const command of config.initial) result = run(state, command);
    assert.equal(config.check(state, result), false, 'opening problem should not already pass');
    for (const command of solutions[id]) result = run(state, command);
    assert.equal(config.check(state, result), true);
    if (config.mutate) {
      config.mutate.apply(state);
      assert.equal(config.check(state, result), false, 'changed input should invalidate the old result');
      for (const command of solutions[id]) result = run(state, command);
      assert.equal(config.check(state, result), true, 'same procedure must adapt to the new input');
    }
  });
}

test('quoted values, escaped glob characters and quote boundaries preserve argument provenance', () => {
  const state = createState({ 'a.txt': 'a\n', 'meeting notes.txt': 'meeting\n', '.hidden.txt': 'hidden\n' });
  run(state, 'file="meeting notes.txt"');
  assert.deepEqual(run(state, 'cat $file').traces[0].argv, ['cat', 'meeting', 'notes.txt']);
  assert.deepEqual(run(state, 'cat "$file"').traces[0].argv, ['cat', 'meeting notes.txt']);
  assert.deepEqual(run(state, "cat '$file'").traces[0].argv, ['cat', '$file']);
  assert.deepEqual(run(state, 'cat "${file}"').traces[0].argv, ['cat', 'meeting notes.txt']);
  assert.deepEqual(run(state, 'cat *.txt').traces[0].argv, ['cat', 'a.txt', 'meeting notes.txt']);
  assert.deepEqual(run(state, 'cat "*".txt').traces[0].argv, ['cat', '*.txt']);
  assert.deepEqual(run(state, 'cat \\*.txt').traces[0].argv, ['cat', '*.txt']);
  assert.deepEqual(run(state, 'cat *.log').traces[0].argv, ['cat', '*.log']);
  assert.deepEqual(run(state, 'cat $absent').traces[0].argv, ['cat']);
  assert.deepEqual(run(state, 'cat "$absent"').traces[0].argv, ['cat', '']);
  state.vars.x = 'a';
  assert.deepEqual(run(state, 'echo "$x""foo"').traces[0].argv, ['echo', 'afoo']);
});

test('redirections open before reads, route stderr separately and follow left-to-right descriptor order', () => {
  const state = createState({ 'notes.txt': 'keep\n' });
  assert.equal(run(state, 'cat missing.txt > empty.txt').status, 1);
  assert.equal(state.files['empty.txt'], '');
  const combined = run(state, 'cat missing.txt > combined.txt 2>&1');
  assert.equal(combined.stderr, '');
  assert.match(state.files['combined.txt'], /No such file/);
  const separate = run(state, 'cat missing.txt 2>&1 > result.txt');
  assert.match(separate.stdout, /No such file/);
  assert.equal(separate.stderr, '');
  assert.equal(state.files['result.txt'], '');
  run(state, 'cat notes.txt > notes.txt');
  assert.equal(state.files['notes.txt'], '');
  run(state, "printf 'first\\n' > result.txt");
  run(state, "printf 'second\\n' >> result.txt");
  assert.equal(state.files['result.txt'], 'first\nsecond\n');
});

test('observation snapshots capture file contents after redirection and at each command, not a later edit', () => {
  const state = createState({ 'run.log': LOG });
  const original = run(state, "grep -F ' ERROR ' run.log");
  state.files['run.log'] = 'changed\n';
  assert.equal(original.traces[0].filesBefore['run.log'], LOG);
  const truncated = run(state, 'cat run.log > run.log');
  assert.equal(truncated.traces[0].filesBefore['run.log'], '');
  assert.equal(truncated.stdout, '');
  const successive = run(state, "printf 'later\\n' > run.log; cat run.log");
  assert.equal(successive.traces[1].filesBefore['run.log'], 'later\n');
});

test('pipeline status is separate from numeric text; conditions act on the entire following pipeline', () => {
  const state = createState({ 'notes.txt': 'DONE\n' });
  const initial = run(state, 'cat missing.txt | wc -l');
  assert.equal(initial.stdout, '0\n'); assert.equal(initial.status, 0);
  assert.deepEqual(initial.traces.map(t => t.status), [1, 0]);
  run(state, 'set -o pipefail');
  assert.equal(run(state, 'cat missing.txt | wc -l').status, 1);
  assert.equal(run(state, 'echo $?').stdout, '1\n');
  assert.equal(run(state, 'echo $?').stdout, '0\n');
  run(state, 'grep -F TODO notes.txt && cat notes.txt | wc -l > skipped.txt');
  assert.equal(Object.hasOwn(state.files, 'skipped.txt'), false);
  assert.equal(run(state, 'grep -F TODO notes.txt').status, 1);
  assert.equal(run(state, 'grep -F TODO missing.txt').status, 2);
  assert.equal(run(state, 'grep -F DONE notes.txt').status, 0);
});

test('unsupported syntax is rejected without executing JavaScript or host commands', () => {
  for (const text of ['echo $(pwd)', 'echo `pwd`', 'cat < notes.txt', 'echo a &', 'echo "unfinished', 'cat |', 'cat >', 'cut -d "  " -f 4']) {
    const result = run(createState(), text);
    assert.equal(result.status, 2, text);
    assert.notEqual(result.stderr, '', text);
  }
});

test('downloaded fixture is exactly the data used by the pipeline exercises', () => {
  assert.equal(readFileSync(new URL('../../../shell-log-pipeline/attachments/run.log', import.meta.url), 'utf8'), LOG);
});

test('report requires saving, inspection, changed input and recalculation; reset removes the changes', () => {
  const dom = new JSDOM('<div id="lab"></div>', { url: 'http://localhost/' });
  const before = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  try {
    mount('logs-report');
    const root = document.getElementById('lab'), input = root.querySelector('input');
    const submit = text => { input.value = text; root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); };
    submit(`${REPORT} > summary.txt`);
    assert.equal(root.querySelector('.task').classList.contains('is-done'), false);
    assert.match(root.querySelector('.task-count').textContent, /2\/4/);
    submit('cat summary.txt');
    assert.match(root.querySelector('.task-count').textContent, /3\/4/);
    root.querySelector('[data-mutate]').click();
    assert.equal(root.querySelector('.task').classList.contains('is-done'), false);
    submit(`${REPORT} > summary.txt`);
    assert.equal(root.querySelector('.task').classList.contains('is-done'), true);
    root.querySelector('[data-reset]').click();
    assert.equal(root.querySelector('.task').classList.contains('is-done'), false);
    assert.equal(root.querySelector('[data-file="summary.txt"]'), null);
    assert.equal(root.querySelector('[data-mutate]'), null, 'input change is introduced only at its task');
  } finally { globalThis.window = before.window; globalThis.document = before.document; dom.window.close(); }
});

test('hints reveal observation before a command, and command buttons fill without executing', () => {
  const dom = new JSDOM('<div id="lab"></div>', { url: 'http://localhost/' });
  const before = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  try {
    mount('args-copy');
    const root = document.getElementById('lab'), hint = () => root.querySelector('[data-hint]'), output = root.querySelector('.output').textContent;
    hint().click();
    assert.match(root.querySelector('.hint').textContent, /分开/);
    assert.equal(root.querySelector('.hint [data-command]'), null);
    hint().click(); hint().click();
    root.querySelector('.hint [data-command]').click();
    assert.equal(root.querySelector('input').value, 'cp "meeting notes.txt" copy.txt');
    assert.equal(root.querySelector('.output').textContent, output);
    assert.equal(root.querySelector('[data-file="copy.txt"]'), null);
    root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.match(root.querySelector('.task-count').textContent, /2\/2/);
    root.querySelector('input').value = 'cat copy.txt';
    root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(root.querySelector('.task').classList.contains('is-done'), true);
  } finally { globalThis.window = before.window; globalThis.document = before.document; dom.window.close(); }
});

test('shared task rendering preserves Git hints, open task lists, progress and completion', () => {
  const dom = new JSDOM('<div id="lab"></div>', { url: 'http://localhost/' });
  const before = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  try {
    mountGit(gitFirst);
    const root = document.getElementById('lab');
    root.querySelector('.task-list').open = true;
    root.querySelector('[data-hint]').click();
    assert.equal(root.querySelector('input').value, 'mkdir git-test');
    for (const command of gitFirstSolution) {
      root.querySelector('input').value = command;
      root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      assert.equal(root.querySelector('.task-list').open, true);
    }
    assert.equal(root.querySelector('.task').classList.contains('is-done'), true);
    assert.equal(root.querySelector('.stamp').textContent, '本课完成');
    assert.equal(root.querySelector('[data-next]').textContent, '下一课 →');
  } finally { globalThis.window = before.window; globalThis.document = before.document; dom.window.close(); }
});

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';

const stagedSolutions = {
  "args-copy": [
    "cp \"meeting notes.txt\" copy.txt",
    "cat copy.txt"
  ],
  "args-glob": [
    "printf '<%s>\\n' *.txt",
    "mutate",
    "printf '<%s>\\n' *.txt"
  ],
  "args-variable": [
    "cat \"$file\"",
    "cat '$file'",
    "cat \"$file\""
  ],
  "args-find": [
    "find . -name \"*.txt\"",
    "cat 资料/deep.txt"
  ],
  "streams-error": [
    "cat missing.txt 2> errors.txt",
    "cat errors.txt"
  ],
  "streams-separate": [
    "cat notes.txt missing.txt > result.txt 2> errors.txt",
    "cat result.txt",
    "cat errors.txt"
  ],
  "streams-pipeline": [
    "set -o pipefail",
    "cat missing.txt | wc -l",
    "echo $?"
  ],
  "streams-condition": [
    "grep -F TODO notes.txt || printf '没有待办\\n'",
    "grep -F DONE notes.txt || printf '没有待办\\n'"
  ],
  "logs-filter": [
    "grep -F ' ERROR ' run.log",
    "grep -F ' ERROR ' run.log | wc -l"
  ],
  "logs-column": [
    "grep -F ' ERROR ' run.log | cut -d ' ' -f 4",
    "grep -F ' ERROR ' run.log | cut -d ' ' -f 4 | wc -l"
  ],
  "logs-count": [
    "grep -F ' ERROR ' run.log | cut -d ' ' -f 4 | sort | uniq -c",
    "grep -F ' ERROR ' run.log | cut -d ' ' -f 4 | sort",
    "grep -F ' ERROR ' run.log | cut -d ' ' -f 4 | sort | uniq -c"
  ],
  "logs-report": [
    "grep -F ' ERROR ' run.log | cut -d ' ' -f 4 | sort | uniq -c | sort -nr | head -n 2 > summary.txt",
    "cat summary.txt",
    "mutate",
    "grep -F ' ERROR ' run.log | cut -d ' ' -f 4 | sort | uniq -c | sort -nr | head -n 2 > summary.txt"
  ]
};
for (const [id, commands] of Object.entries(stagedSolutions)) {
  test(id + ': each teaching step advances only after its operation', () => {
    const dom = new JSDOM('<div id="lab"></div>', { url: 'http://localhost/' });
    const before = { window: globalThis.window, document: globalThis.document };
    globalThis.window = dom.window; globalThis.document = dom.window.document;
    try {
      mount(id);
      const root = document.getElementById('lab');
      assert.equal(root.querySelector('.cli-files').open, false);
      assert.equal(root.querySelector('.task').classList.contains('is-done'), false);
      for (const command of commands) {
        if (command === 'mutate') root.querySelector('[data-mutate]').click();
        else {
          root.querySelector('input').value = command;
          root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        }
      }
      assert.equal(root.querySelector('.task').classList.contains('is-done'), true);
      assert.equal(root.querySelector('[data-next]').hidden, false);
      assert.equal(root.querySelector('[data-hint]'), null);
      // Stage inspection must not change terminal output or undo completion.
      const prior = root.querySelector('.output').textContent;
      root.querySelector('[data-trace]')?.click();
      assert.equal(root.querySelector('.output').textContent, prior);
      assert.equal(root.querySelector('.task').classList.contains('is-done'), true);
    } finally { globalThis.window = before.window; globalThis.document = before.document; dom.window.close(); }
  });
}

test('file editing does not fabricate a new execution, and filename completion quotes spaces', () => {
  const dom = new JSDOM('<div id="lab"></div>', { url: 'http://localhost/' });
  const before = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  try {
    mount('logs-filter');
    const root = document.getElementById('lab');
    const oldView = root.querySelector('.observation').textContent;
    root.querySelector('[data-edit]').click();
    root.querySelector('textarea').value = '2026-10-01 09:00:00 ERROR mesh new\n';
    root.querySelector('[data-save]').click();
    assert.equal(root.querySelector('.observation').textContent, oldView, 'editing must retain the old execution input/output');
    root.querySelector('input').value = "grep -F ' ERROR ' run.log";
    root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.match(root.querySelector('.observation').textContent, /mesh new/);
    mount('args-copy');
    const input = document.querySelector('input'); input.value = 'cat meeting';
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assert.equal(input.value, 'cat "meeting notes.txt" ');
  } finally { globalThis.window = before.window; globalThis.document = before.document; dom.window.close(); }
});
const parityCases = [
  { text: 'cp "meeting notes.txt" copy.txt', files: { 'meeting notes.txt': 'meeting\n' }, outputs: ['copy.txt'] },
  { text: 'file="meeting notes.txt"; cat "$file"', files: { 'meeting notes.txt': 'meeting\n' } },
  { text: "printf '<%s>\\n' *.txt", files: { 'a.txt': 'a\n', 'meeting notes.txt': 'meeting\n', '.hidden.txt': 'hide\n' } },
  { text: "printf '<%s>\\n' '*.txt'", files: {} },
  { text: 'cat notes.txt missing.txt > result.txt 2> errors.txt', files: { 'notes.txt': 'keep\n' }, outputs: ['result.txt'] },
  { text: 'cat missing.txt | wc -l', files: {} },
  { text: 'set -o pipefail; cat missing.txt | wc -l', files: {} },
  { text: "grep -F TODO notes.txt || printf '没有待办\\n'", files: { 'notes.txt': 'DONE\n' } },
  { text: `${PIPE} | uniq -c`, files: { 'run.log': LOG } },
  { text: `${REPORT} > summary.txt`, files: { 'run.log': LOG }, outputs: ['summary.txt'] },
];
for (const fixture of parityCases) {
  test(`real Bash parity: ${fixture.text}`, { skip: !existsSync(bash) }, () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'latentk-cli-'));
    try {
      for (const [name, value] of Object.entries(fixture.files)) {
        const target = path.join(directory, name); mkdirSync(path.dirname(target), { recursive: true }); writeFileSync(target, value);
      }
      const actual = spawnSync(bash, ['--noprofile', '--norc', '-c', fixture.text], { cwd: directory, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
      assert.ifError(actual.error);
      const state = createState(fixture.files), modeled = run(state, fixture.text);
      assert.equal(modeled.status, actual.status);
      assert.equal(modeled.stdout.trim(), actual.stdout.trim());
      assert.equal(Boolean(modeled.stderr), Boolean(actual.stderr));
      for (const name of fixture.outputs ?? []) assert.equal(state.files[name], readFileSync(path.join(directory, name), 'utf8'));
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });
}
