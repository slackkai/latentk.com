import { createState, run, linesOf } from './engine.js';
import { scenes } from './scenes.js';
import { lessons } from './lessons.js';
import { borrowFonts, jumpToHeading, escapeHtml as esc } from '../../../linux-cli/attachments/lab/frame.js';
import { paintTask } from '../../../progressive-git/attachments/lab/task-view.js';

const destination = value => value.kind === 'file' ? value.path : value.kind === 'pipe' ? '下一段' : '终端';
const commandName = t => ['sort', 'uniq', 'head'].includes(t.argv?.[0]) ? t.argv.join(' ') : t.argv?.[0] ?? '赋值';
const textPreview = (text, limit = 6) => {
  const rows = linesOf(text);
  return '<div class="cell-body">' + (rows.slice(0, limit).map((line, i) => '<div class="cli-text-row" title="' + esc(line) + '"><span class="cli-line-number">' + (i + 1) + '</span><code>' + (esc(line) || '&nbsp;') + '</code></div>').join('') || '<p class="blank">空</p>') + '</div>' +
    (rows.length > limit ? '<details class="cli-full-text"><summary>展开全部 ' + rows.length + ' 行</summary><pre>' + esc(text) + '</pre></details>' : '');
};

export function mount(id) {
  borrowFonts();
  const config = scenes[id], lesson = lessons[id], root = document.getElementById('lab');
  if (!config || !lesson || !root) throw new Error('Unknown scene: ' + id);
  root.className = 'lab'; root.dataset.mode = config.mode;
  root.innerHTML = '<header class="lab-head"><span class="lab-tag">🧪 沙盒</span><h1 class="lab-title">' + esc(config.title) + '</h1><button type="button" class="lab-btn is-quiet" data-reset title="回到这一课开始时的样子">↺ 重来</button></header>' +
    '<div class="stage observation cli-observation" aria-label="执行过程"></div>' +
    '<details class="panel cli-files"><summary class="panel-title">练习文件 <span class="file-summary"></span></summary><ul class="files file-tabs" aria-label="练习文件"></ul><div class="file-content"></div></details>' +
    '<div class="task" aria-live="polite"></div><div class="actions scenario-action" hidden></div>' +
    '<div class="editor" hidden><p class="editor-head"></p><textarea aria-label="文件内容" spellcheck="false"></textarea><div class="editor-tools"><span class="spacer"></span><button type="button" class="lab-btn is-quiet" data-cancel>取消</button><button type="button" class="lab-btn" data-save>保存</button></div></div>' +
    '<div class="term terminal"><div class="term-out output" role="log" aria-label="终端输出"></div><form class="term-line"><label for="command"><span class="t-prompt">~/练习 $</span></label><input id="command" type="text" aria-label="命令" placeholder="在这里输入命令，回车执行" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"><button type="submit" class="lab-btn" aria-label="执行命令">⏎</button></form></div><div class="chips"></div>';
  const $ = selector => root.querySelector(selector);
  const observation = $('.observation'), output = $('.output'), input = $('input'), drawer = $('.cli-files'), editor = $('.editor');
  const history = []; let historyPos = 0, hintIndex = 0, state, last, selected, mutated, stepIndex, editing, traceIndex, previous = new Map();

  function print(text, kind = '') {
    const line = document.createElement('div');
    line.className = 't-line' + (kind === 'command' ? ' t-cmd' : kind === 'error-text' ? ' t-err' : kind === 'notice' ? ' t-note' : kind === 'intro' ? ' t-intro' : '');
    if (kind === 'command') line.innerHTML = '<span class="t-prompt">~/练习 $</span> ' + esc(text.startsWith('$ ') ? text.slice(2) : text);
    else line.textContent = text;
    output.append(line);
    while (output.children.length > 80) output.firstElementChild.remove();
  }
  function changed(key, value, animate) {
    const isChanged = animate && previous.get(key) !== value;
    previous.set(key, value); return isChanged ? ' is-fresh' : '';
  }
  function sheet(title, text, options = {}) {
    const { key = title, target, animate = false, error = false } = options;
    return '<article class="cell sheet' + changed(key, text, animate) + '"><div class="cell-name"><span>' + esc(title) + '</span><span class="badge ' + (error ? 'warn' : 'dim') + '">' + linesOf(text).length + ' 行' + (target ? ' · ' + esc(target) : '') + '</span></div>' + textPreview(text) + '</article>';
  }
  function renderObservation(animate) {
    const traces = last.traces.filter(t => !t.skipped), current = traces[Math.min(traceIndex, traces.length - 1)];
    if (config.mode === 'args') {
      const argv = current?.argv ?? [];
      observation.innerHTML = '<div class="panel-title cli-panel-head"><span>输入的一行</span><span class="badge ' + (last.status ? 'warn' : 'ok') + '">退出 ' + last.status + '</span></div><code class="cli-source">' + esc(last.text) + '</code>' +
        (config.showVars ? '<div class="cli-variables">' + Object.entries(state.vars).map(([name, value]) => '<span><b>' + esc(name) + '</b><code>' + esc(value) + '</code></span>').join('') + '</div>' : '') +
        '<div class="cli-model-arrow" aria-hidden="true">↓</div><div class="panel-title cli-panel-head"><span>交给程序</span><span class="badge dim">' + Math.max(0, argv.length - 1) + ' 个参数</span></div><div class="cli-arguments">' +
        (argv.map((word, i) => '<div class="cell cli-argument ' + (i === 0 ? 'cli-program' : '') + changed('arg:' + i, word, animate) + '"><small>' + (i === 0 ? '命令名' : '参数 ' + i) + '</small><code>' + esc(word === '' ? '空字符串' : word) + '</code></div>').join('') || '<p class="empty">变量已保存。</p>') + '</div>';
      if (id === 'args-copy') observation.innerHTML += '<div class="cli-file-pair">' + sheet('meeting notes.txt', state.files['meeting notes.txt'], { key: 'source', animate }) + '<span class="cli-transfer-arrow" aria-hidden="true">→</span>' + sheet('copy.txt', state.files['copy.txt'] ?? '', { key: 'copy', animate, target: state.files['copy.txt'] === undefined ? '尚未创建' : '已创建' }) + '</div>';
    } else {
      const navigation = last.traces.map((t, i) => {
        const n = last.traces.slice(0, i).filter(x => !x.skipped).length;
        return t.skipped ? '<div class="cell cli-step skipped"><span>—</span><b>' + esc(t.label.split(' ')[0]) + '</b><small>未执行</small></div>' :
          '<button type="button" class="lab-btn is-quiet cli-step' + (n === traceIndex ? ' active' : '') + changed('trace:' + n, t.stdout + t.stderr, animate) + '" data-trace="' + n + '" aria-pressed="' + (n === traceIndex) + '" title="' + esc(t.label) + '"><span>' + (n + 1) + '</span><b>' + esc(commandName(t)) + '</b><small>' + linesOf(t.stdout).length + ' 行' + (t.status ? ' · 退出 ' + t.status : '') + '</small></button>';
      }).join('');
      observation.innerHTML = '<div class="panel-title cli-panel-head"><span>' + (config.mode === 'pipeline' ? '管道' : '命令与通道') + '</span><div class="cli-status-group">' +
        (config.showPipefail ? '<span class="ref">pipefail ' + (state.pipefail ? '开' : '关') + '</span>' : '') + '<span class="badge ' + (last.status ? 'warn' : 'ok') + '">整体退出 ' + last.status + '</span></div></div><div class="cli-pipeline" style="--steps:' + Math.max(1, last.traces.length) + '" aria-label="命令步骤">' + navigation + '</div>';
      if (current) {
        observation.innerHTML += '<div class="panel-title cli-inspection-head"><code>' + esc(current.label) + '</code><span>退出 ' + current.status + '</span></div>';
        if (config.mode === 'pipeline') {
          const fileArg = current.argv[0] === 'grep' && current.argv.at(-1) === 'run.log';
          const fileRead = current.argv[0] === 'cat' && current.argv.length === 2 && Object.hasOwn(current.filesBefore, current.argv[1]);
          const source = fileArg ? current.filesBefore['run.log'] : fileRead ? current.filesBefore[current.argv[1]] : current.input;
          observation.innerHTML += '<div class="cli-sheets">' + sheet('收到', source, { key: 'input', animate, target: fileArg ? 'run.log' : fileRead ? current.argv[1] : '前一段的输出' }) + '<span class="cli-transfer-arrow" aria-hidden="true">→</span>' + sheet('交出', current.stdout, { key: 'output', animate, target: destination(current.destinations[1]) }) + '</div>' + (current.stderr ? '<p class="t-err">' + esc(current.stderr) + '</p>' : '');
        } else observation.innerHTML += '<div class="cli-sheets cli-channels">' + sheet('标准输出 · 1', current.stdout, { key: 'stdout', animate, target: '→ ' + destination(current.destinations[1]) }) + sheet('标准错误 · 2', current.stderr, { key: 'stderr', animate, target: '→ ' + destination(current.destinations[2]), error: true }) + '</div>';
      }
    }
    observation.innerHTML = '<section class="panel">' + observation.innerHTML + '</section>';
  }
  function renderFiles(animate) {
    const names = Object.keys(state.files);
    if (!names.includes(selected)) selected = names[0];
    $('.file-summary').textContent = names.length + ' 份';
    $('.file-tabs').innerHTML = names.map(name => '<li><button type="button" class="file-chip' + changed('file:' + name, state.files[name], animate) + '" data-file="' + esc(name) + '" aria-pressed="' + (name === selected) + '">' + esc(name) + '</button></li>').join('');
    $('.file-content').innerHTML = '<div class="cell is-editable"><div class="cell-name"><span>' + esc(selected) + '</span><button type="button" class="lab-btn is-quiet" data-edit>编辑</button></div>' + textPreview(state.files[selected] ?? '') + '</div>';
    $('.chips').innerHTML = '试试：<code role="button" tabindex="0" data-command="help">help</code> <code role="button" tabindex="0" data-command="' + esc('cat ' + JSON.stringify(selected)) + '">cat ' + esc(JSON.stringify(selected)) + '</code>';
  }
  function checkSteps() {
    const old = stepIndex;
    while (stepIndex < lesson.steps.length && lesson.steps[stepIndex].check({ state, result: last, mutated, trace: last.traces.filter(t => !t.skipped)[traceIndex] })) stepIndex++;
    if (old !== stepIndex) hintIndex = 0;
  }
  function renderTask() {
    const done = stepIndex === lesson.steps.length, step = lesson.steps[stepIndex];
    const message = !done && hintIndex ? step.hints[hintIndex - 1] : '';
    const extra = message ? '<div class="task-text cli-hint hint">' +
      (hintIndex === step.hints.length && step.command
        ? '<code role="button" tabindex="0" data-command="' + esc(message) + '">' + esc(message) + '</code>'
        : esc(message)) + '</div>' : '';
    paintTask($('.task'), {
      tasks: lesson.steps.map(item => ({ text: esc(item.text) })), index: stepIndex,
      doneText: esc(config.done), next: lesson.next,
      hint: done ? null : 'progressive', hintDisabled: !done && hintIndex >= step.hints.length,
      hintTitle: '逐次展开提示', extra,
    });
    const action = config.mutate && !mutated && step?.action === 'mutate';
    $('.scenario-action').hidden = !action;
    $('.scenario-action').innerHTML = action ? '<button type="button" class="lab-btn" data-mutate>' + esc(config.mutate.label) + '</button>' : '';
  }
  function render(animate = false) { renderObservation(animate); renderFiles(animate); renderTask(); }
  function execute(text, initial = false) {
    if (!text.trim()) return;
    if (text === 'clear') { output.replaceChildren(); return; }
    print('$ ' + text, 'command');
    if (text === 'help') {
      print(config.mode === 'args' ? 'cp、cat、printf、find . -name；变量、引号、* / ?。' : config.mode === 'streams' ? 'cat、grep -F、wc -l、printf、echo $?、set -o pipefail / set +o pipefail；重定向、|、&&、||。' : 'cat、grep -F、wc -l、cut -d / -f、sort -n / -r、uniq -c、head -n；管道与重定向。', 'intro');
      print('↑ ↓ 翻历史；Tab 补全命令或文件；Ctrl+L 清屏。可以在“练习文件”里编辑文件。', 'intro'); return;
    }
    last = run(state, text);
    if (last.stdout) print(last.stdout.replace(/\n$/, ''));
    if (last.stderr) print(last.stderr.replace(/\n$/, ''), 'error-text');
    const traces = last.traces.filter(t => !t.skipped), failed = traces.findIndex(t => t.status !== 0);
    traceIndex = config.mode === 'streams' && failed >= 0 ? failed : Math.max(0, traces.length - 1);
    if (!initial) checkSteps();
    render(!initial); output.scrollTop = output.scrollHeight;
  }
  function reset() {
    state = createState(config.files); hintIndex = 0; stepIndex = 0; selected = config.selected; mutated = false; previous = new Map();
    traceIndex = 0; editing = null; editor.hidden = true; drawer.open = false;
    history.length = 0; historyPos = 0; output.replaceChildren(); input.value = '';
    for (const text of config.initial) execute(text, true);
    render();
  }
  $('form').addEventListener('submit', event => {
    event.preventDefault(); const text = input.value.trim(); if (!text) return;
    if (history.at(-1) !== text) history.push(text); historyPos = history.length;
    input.value = ''; execute(text); input.focus({ preventScroll: true });
  });
  root.addEventListener('click', event => {
    const command = event.target.closest('[data-command]');
    if (command) { input.value = command.dataset.command; input.focus({ preventScroll: true }); return; }
    const button = event.target.closest('button'); if (!button) return;
    if (button.hasAttribute('data-reset')) reset();
    else if (button.hasAttribute('data-next')) jumpToHeading(lesson.next);
    else if (button.hasAttribute('data-file')) { selected = button.dataset.file; renderFiles(false); }
    else if (button.hasAttribute('data-trace')) { traceIndex = Number(button.dataset.trace); checkSteps(); render(false); }
    else if (button.hasAttribute('data-command')) { input.value = button.dataset.command; input.focus({ preventScroll: true }); }
    else if (button.hasAttribute('data-hint')) {
      hintIndex++; renderTask();
    } else if (button.hasAttribute('data-mutate') && !mutated && lesson.steps[stepIndex]?.action === 'mutate') {
      config.mutate.apply(state); mutated = true; print('输入已改变；已保存的结果仍保留。', 'notice'); checkSteps(); render(true);
    } else if (button.hasAttribute('data-edit')) {
      editing = selected; editor.hidden = false; $('.editor-head').innerHTML = '编辑 <code>' + esc(editing) + '</code>'; $('textarea').value = state.files[editing]; $('textarea').focus({ preventScroll: true });
    } else if (button.hasAttribute('data-cancel')) { editor.hidden = true; editing = null; }
    else if (button.hasAttribute('data-save') && editing) {
      state.files[editing] = $('textarea').value; print('已保存 ' + editing, 'notice'); editor.hidden = true; editing = null; render(true);
    }
  });
  root.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('code[data-command]')) { event.preventDefault(); event.target.click(); }
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowUp' && historyPos > 0) { event.preventDefault(); input.value = history[--historyPos]; }
    else if (event.key === 'ArrowDown' && historyPos < history.length) { event.preventDefault(); input.value = history[++historyPos] ?? ''; }
    else if (event.key === 'l' && event.ctrlKey) { event.preventDefault(); output.replaceChildren(); }
    else if (event.key === 'c' && event.ctrlKey && !String(window.getSelection())) { event.preventDefault(); print('$ ' + input.value + '^C', 'command'); input.value = ''; }
    else if (event.key === 'Tab' && !event.shiftKey && input.value.trim()) {
      const match = input.value.match(/(?:^|\s)([^\s"']*)$/);
      if (!match) return;
      const word = match[1], first = input.value.trim() === word;
      const pool = first ? ['cat', 'cp', 'printf', 'echo', 'find', 'grep', 'wc', 'cut', 'sort', 'uniq', 'head', 'set', 'help', 'clear'] : Object.keys(state.files);
      const hits = pool.filter(name => name.startsWith(word));
      if (hits.length === 1) {
        event.preventDefault();
        const text = first ? hits[0] : '"' + hits[0].replace(/[\\"$`]/g, '\\$&') + '"';
        input.value = input.value.slice(0, input.value.length - word.length) + text + ' ';
      }
      else if (hits.length > 1) { event.preventDefault(); print(hits.join('  '), 'notice'); }
    }
  });
  reset();
}
