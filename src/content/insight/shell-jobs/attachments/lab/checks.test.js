import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { createJobs, runJobs, actJobs, createEnvironment, runEnvironment, createScripts, runScripts } from './models.js';
import { programs, environmentPrograms } from './programs.js';
import { mount } from './ui.js';

export const solutions = {
  'jobs-foreground': ['sleep 30', { action: 'interrupt' }, 'pwd'],
  'jobs-resume': [{ action: 'suspend' }, 'jobs -l', 'bg %1', { action: 'advance' }, 'fg %1', { action: 'interrupt' }],
  'jobs-stop': ['pid=$!', 'jobs -l', 'kill %1', 'wait "$pid"; echo $?'],
  'env-path': ['type -a report', 'report --version', 'PATH=/usr/bin:/usr/local/bin', 'command -v report; report --version'],
  'env-export': ['export GREETING', './show-env.sh', 'GREETING=once ./show-env.sh', './show-env.sh'],
  'env-source': ['bash set-env.sh', '. ./set-env.sh', { action: 'new-window' }, 'echo "$GREETING"'],
  'script-args': ['bash args.sh "data/run two.log"', 'bash args.sh data/run two.log', 'bash args.sh "data/run two.log"'],
  'script-guard': ['bash checked.sh missing.log', 'bash checked.sh', 'bash checked.sh empty.log'],
  'script-repeat': ['bash report.sh run.log out', 'cat out/summary.txt', 'bash report.sh run.log out', 'bash report.sh missing.log out'],
};
for (const [id, commands] of Object.entries(solutions)) {
  test(id + ': every task can be completed through the real interface', () => {
    const dom = new JSDOM('<div id="lab"></div>', { url: 'http://localhost/' });
    const before = { window: globalThis.window, document: globalThis.document };
    globalThis.window = dom.window; globalThis.document = dom.window.document;
    try {
      mount(id); const root = document.getElementById('lab');
      assert.equal(root.querySelector('.task').classList.contains('is-done'), false);
      for (const operation of commands) {
        if (typeof operation === 'object') root.querySelector(`[data-action="${operation.action}"]`).click();
        else {
          assert.equal(root.querySelector('input').readOnly, false, 'Bash needs a usable prompt before a command');
          root.querySelector('input').value = operation;
          root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        }
      }
      assert.equal(root.querySelector('.stamp').textContent, '本课完成');
      assert.ok(root.querySelector('[data-next]'));
      root.querySelector('[data-reset]').click();
      assert.equal(root.querySelector('.task').classList.contains('is-done'), false);
    } finally { globalThis.window = before.window; globalThis.document = before.document; dom.window.close(); }
  });
}

test('suspension preserves the PID, while the sleep deadline follows elapsed time', () => {
  const state = createJobs(); runJobs(state, 'sleep 30');
  const pid = state.foreground;
  assert.equal(runJobs(state, 'pwd').status, 2);
  actJobs(state, 'suspend'); actJobs(state, 'advance');
  assert.equal(state.jobs[0].remaining, 20); assert.equal(state.jobs[0].state, 'stopped');
  runJobs(state, 'bg %1'); actJobs(state, 'advance');
  assert.equal(state.jobs[0].remaining, 10);
  runJobs(state, 'fg %1'); assert.equal(state.foreground, pid);
  actJobs(state, 'interrupt'); assert.equal(state.foreground, null);
  assert.equal(state.jobs[0].pid, pid); assert.equal(state.jobs[0].code, 130);
});

test('a stopped sleep past its deadline cannot finish until it is resumed', () => {
  const state = createJobs(); runJobs(state, 'sleep 10'); actJobs(state, 'suspend'); actJobs(state, 'advance');
  assert.equal(state.jobs[0].remaining, 0); assert.equal(state.jobs[0].state, 'stopped');
  runJobs(state, 'fg %1'); assert.equal(state.jobs[0].state, 'ended'); assert.equal(state.jobs[0].code, 0); assert.equal(state.foreground, null);
});

test('normal foreground completion returns the prompt; background completion does not alter the last command status', () => {
  const state = createJobs(); runJobs(state, 'sleep 10'); actJobs(state, 'advance');
  assert.equal(state.foreground, null); assert.equal(state.status, 0);
  runJobs(state, 'sleep 10 &'); runJobs(state, 'unknown');
  assert.equal(state.status, 127); actJobs(state, 'advance');
  assert.equal(state.status, 127); assert.equal(state.jobs[1].code, 0);
});

test('export and temporary assignments preserve snapshots and parent values', () => {
  const state = createEnvironment(); runEnvironment(state, 'GREETING="two words"');
  assert.equal(runEnvironment(state, './show-env.sh').stdout, 'GREETING=未传入\n');
  const oldChild = state.child;
  runEnvironment(state, 'export GREETING');
  assert.equal(oldChild.vars.GREETING, undefined);
  assert.equal(runEnvironment(state, './show-env.sh').stdout, 'GREETING=two words\n');
  assert.equal(runEnvironment(state, 'GREETING=once ./show-env.sh').stdout, 'GREETING=once\n');
  assert.equal(state.vars.GREETING, 'two words');
  assert.equal(runEnvironment(state, 'GREETING=once printf "%s\\n" "$GREETING"').stdout, 'two words\n', 'command words expand before temporary assignments');
  runEnvironment(state, 'unset GREETING');
  assert.equal(state.exported.has('GREETING'), false);
});

test('parameter and input failures do not touch old summaries; empty input produces an empty valid summary', () => {
  const state = createScripts();
  for (const command of ['bash report.sh', 'bash report.sh missing.log out', 'bash report.sh run.log missing-directory']) {
    const result = runScripts(state, command); assert.notEqual(result.status, 0); assert.equal(state.files['out/summary.txt'], '旧摘要\n');
  }
  assert.equal(runScripts(state, 'bash report.sh run.log out').status, 0);
  const report = state.files['out/summary.txt'];
  assert.equal(runScripts(state, 'bash report.sh run.log out').status, 0);
  assert.equal(state.files['out/summary.txt'], report);
  assert.equal(runScripts(state, 'bash report.sh out/summary.txt out').status, 1);
  assert.equal(state.files['out/summary.txt'], report);
  assert.equal(runScripts(state, 'bash report.sh empty.log out').status, 0);
  assert.equal(state.files['out/summary.txt'], '');
});

test('keyboard Ctrl+Z and Ctrl+C operate only the simulated foreground task', () => {
  const dom = new JSDOM('<div id="lab"></div>', { url: 'http://localhost/' });
  const before = { window: globalThis.window, document: globalThis.document };
  globalThis.window = dom.window; globalThis.document = dom.window.document;
  try {
    mount('jobs-resume'); const root = document.getElementById('lab'), input = root.querySelector('input');
    assert.equal(input.readOnly, true);
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    assert.equal(input.readOnly, false); assert.match(root.querySelector('.stage').textContent, /暂停/);
    input.value = 'fg %1'; root.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(input.readOnly, true);
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true }));
    assert.equal(input.readOnly, false); assert.match(root.querySelector('.stage').textContent, /130/);
  } finally { globalThis.window = before.window; globalThis.document = before.document; dom.window.close(); }
});

test('downloaded programs exactly match the sources presented by the models', () => {
  for (const [name, source] of Object.entries(programs)) assert.equal(readFileSync(new URL(`../../../shell-scripts/attachments/scripts/${name}`, import.meta.url), 'utf8'), source);
  for (const [name, source] of Object.entries(environmentPrograms)) assert.equal(readFileSync(new URL(`../../../shell-environment/attachments/scripts/${name}`, import.meta.url), 'utf8'), source);
});

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
function workspace(callback) {
  const directory = mkdtempSync(path.join(tmpdir(), 'latentk-advanced-'));
  try {
    const files = createScripts().files;
    for (const [name, text] of Object.entries({ ...files, ...programs, ...environmentPrograms })) {
      const target = path.join(directory, name); mkdirSync(path.dirname(target), { recursive: true }); writeFileSync(target, text);
    }
    return callback(directory);
  } finally {
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.match(path.basename(directory), /^latentk-advanced-/);
    rmSync(directory, { recursive: true, force: true });
  }
}
const invoke = (directory, text) => {
  const result = spawnSync(bash, ['--noprofile', '--norc', '-c', text], { cwd: directory, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
  assert.ifError(result.error); return result;
};
const scriptCases = ['bash basic.sh "data/run two.log"', 'bash args.sh "data/run two.log"', 'bash args.sh data/run two.log', 'bash args.sh missing.log', 'bash checked.sh', 'bash checked.sh missing.log', 'bash checked.sh empty.log', 'bash report.sh', 'bash report.sh run.log out', 'bash report.sh missing.log out', 'bash report.sh empty.log out', 'bash report.sh out/summary.txt out'];
for (const command of scriptCases) test('Bash script parity: ' + command, { skip: !existsSync(bash) }, () => workspace(directory => {
  const actual = invoke(directory, command), state = createScripts(), model = runScripts(state, command);
  assert.equal(model.status, actual.status); assert.equal(model.stdout, actual.stdout); assert.equal(Boolean(model.stderr), Boolean(actual.stderr));
  assert.equal(state.files['out/summary.txt'], readFileSync(path.join(directory, 'out/summary.txt'), 'utf8'));
}));

const envCases = [
  ['GREETING=hello', './show-env.sh'],
  ['GREETING="two words"', 'export GREETING', './show-env.sh'],
  ['export GREETING=hello', 'GREETING=once ./show-env.sh', 'echo "$GREETING"'],
  ['GREETING=launcher', 'export GREETING', 'bash set-env.sh', 'echo "$GREETING"'],
  ['GREETING=launcher', '. ./set-env.sh', 'echo "$GREETING"'],
];
for (const commands of envCases) test('Bash environment parity: ' + commands.join('; '), { skip: !existsSync(bash) }, () => workspace(directory => {
  // Explicit bash invocation avoids depending on executable bits of downloaded files.
  const actual = invoke(directory, 'unset GREETING; ' + commands.map(command => command.replace('./show-env.sh', 'bash show-env.sh')).join('; '));
  const state = createEnvironment(); let stdout = '';
  for (const command of commands) stdout += runEnvironment(state, command).stdout;
  assert.equal(stdout, actual.stdout); assert.equal(state.status, actual.status);
}));

test('real Bash can request TERM and wait for its own newly created background child', { skip: !existsSync(bash) }, () => workspace(directory => {
  const actual = invoke(directory, 'sleep 5 & pid=$!; kill "$pid"; wait "$pid"; echo $?');
  assert.equal(actual.status, 0); assert.equal(actual.stdout.trim(), '143');
}));
