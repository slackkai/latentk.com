import { lessons } from './lessons.js';
import { programs, environmentPrograms } from './programs.js';
import { paintTask } from '../../../progressive-git/attachments/lab/task-view.js';
import { borrowFonts, jumpToHeading, escapeHtml as esc } from '../../../linux-cli/attachments/lab/frame.js';

const row = (label, value) => `<div class="adv-row"><span>${esc(label)}</span><code>${esc(value)}</code></div>`;
const cell = (title, content, badge = '') => `<article class="cell"><div class="cell-name"><span>${esc(title)}</span>${badge ? `<span class="badge dim">${esc(badge)}</span>` : ''}</div><div class="cell-body">${content}</div></article>`;
const variables = (values, exported) => Object.entries(values).map(([name, value]) => `<div class="adv-row"><code>${esc(name)}</code><code>${esc(value)}</code>${exported ? `<span class="badge ${exported.has(name) ? 'ok' : 'dim'}">${exported.has(name) ? '导出' : '本地'}</span>` : ''}</div>`).join('') || '<div class="blank">未传入变量</div>';

export function mount(id) {
  const config = lessons[id]; if (!config) throw new Error('Unknown lesson ' + id);
  borrowFonts();
  const root = document.getElementById('lab'); root.className = 'lab';
  root.innerHTML = `<header class="lab-head"><span class="lab-tag">🧪 沙盒</span><h1 class="lab-title">${esc(config.title)}</h1><button type="button" class="lab-btn is-quiet" data-reset title="回到这一课开始时的样子">↺ 重来</button></header>
    <div class="stage" aria-label="状态观察"></div>
    <details class="panel adv-source"><summary class="panel-title">示例程序源码 <span class="source-summary"></span></summary><div></div></details>
    <details class="panel adv-files"><summary class="panel-title">练习文件 <span class="file-summary"></span></summary><ul class="files" aria-label="练习文件"></ul><div class="adv-file-content"></div></details>
    <div class="task" aria-live="polite"></div><div class="actions"></div>
    <div class="editor" hidden><p class="editor-head"></p><textarea spellcheck="false" aria-label="文件内容"></textarea><div class="editor-tools"><span class="spacer"></span><button type="button" class="lab-btn is-quiet" data-cancel>取消</button><button type="button" class="lab-btn" data-save>保存</button></div></div>
    <div class="term"><div class="term-out" role="log" aria-label="终端输出"></div><form class="term-line"><label for="advanced-command"><span class="t-prompt">~/练习 $</span></label><input id="advanced-command" aria-label="命令" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="在这里输入命令，回车执行"><button type="submit" class="lab-btn" aria-label="执行命令">⏎</button></form></div><div class="chips"></div>`;
  const $ = selector => root.querySelector(selector), out = $('.term-out'), input = $('input');
  let state, last, index = 0, selected, editing = null;
  const history = []; let historyPosition = 0;
  function print(text, kind = '') {
    if (!text) return;
    const line = document.createElement('div'); line.className = 't-line ' + kind;
    if (kind === 't-cmd') line.innerHTML = '<span class="t-prompt">~/练习 $</span> ' + esc(text);
    else line.textContent = text.replace(/\n$/, '');
    out.append(line); while (out.children.length > 80) out.firstElementChild.remove();
    out.scrollTop = out.scrollHeight;
  }
  function check() {
    while (index < config.tasks.length && config.tasks[index].check({ state, result: last })) index++;
  }
  function render() {
    const stage = $('.stage');
    if (state.kind === 'jobs') {
      const children = state.jobs.map(job => cell(`PID ${job.pid} · 作业 ${job.id}`, row('命令', job.command) + row('状态', job.state === 'running' ? '运行' : job.state === 'stopped' ? '暂停' : '已结束') + (job.state !== 'ended' ? row('位置', job.place === 'foreground' ? '前台' : '后台') + row('距模拟唤醒时刻', job.remaining + ' 秒') : '') + (job.code !== null ? row('结束状态', String(job.code)) : ''))).join('');
      stage.innerHTML = `<section class="panel"><p class="panel-title">本课启动记录 · 模拟时钟 ${state.clock} 秒</p><div class="adv-pair">${cell('Bash · PID 100', row('键盘交给', state.foreground === null ? 'Bash' : 'PID ' + state.foreground) + row('提示符', state.foreground === null ? '可输入下一条命令' : '等待前台任务') + (state.vars.pid ? row('变量 pid', state.vars.pid) : ''))}<div class="adv-stack">${children || '<p class="empty">还没有启动进程。</p>'}</div></div></section>`;
    } else if (state.kind === 'environment') {
      const path = state.vars.PATH ?? '';
      stage.innerHTML = `<section class="panel"><p class="panel-title">窗口 ${esc(state.windowName)} · 当前 shell</p><div class="adv-pair">${cell('shell 中的变量', variables(state.vars, state.exported))}${cell(state.child ? '上次启动：' + state.child.program : '子程序收到的环境', state.child ? variables(state.child.vars) : '<div class="blank">运行示例程序后查看</div>')}</div>${state.previousWindow ? `<div class="adv-spaced">${cell('窗口 ' + state.previousWindow.name + ' 留下的值', variables(state.previousWindow.vars))}</div>` : ''}<div class="adv-path"><span class="ref">PATH</span>${path.split(':').map((directory, i) => `<span class="ref">${i + 1} · ${esc(directory || '当前目录')}</span>`).join(' → ')}</div>${state.lookup ? `<p class="panel-title">上次查找命中：<b>${esc(state.lookup.selected ?? '未找到')}</b></p>` : ''}</section>`;
    } else {
      const call = state.call;
      stage.innerHTML = `<section class="panel"><p class="panel-title">上次脚本调用：${call ? esc(call.program) : '无'} · 上条命令状态 ${last.status}</p><div class="adv-pair">${cell('脚本收到的参数', call ? variables(Object.fromEntries(Object.entries(call.variables).map(([key, value]) => ['$' + key, value]))) : '<div class="blank">等待调用</div>')}${cell('这次经过的检查与操作', call?.observations.map(item => `<div class="adv-row"><span>${esc(item.name)}</span><code title="${esc(item.value)}">${esc(item.value || '空')}</code><span class="badge ${item.status ? 'warn' : 'dim'}">${item.status}</span></div>`).join('') || '<div class="blank">等待调用</div>')}</div></section>`;
    }
    const sources = state.kind === 'environment' ? environmentPrograms : state.kind === 'scripts' ? programs : {};
    const visibleSources = state.kind === 'scripts' ? { [state.program]: programs[state.program] } : sources;
    const sourceEntries = Object.entries(visibleSources);
    $('.adv-source').hidden = !sourceEntries.length;
    $('.source-summary').textContent = sourceEntries.length ? sourceEntries.length + ' 份' : '';
    $('.adv-source > div').innerHTML = sourceEntries.map(([name, text]) => cell(name, `<pre>${esc(text)}</pre>`)).join('');
    const names = Object.keys(state.files); $('.adv-files').hidden = !names.length;
    $('.file-summary').textContent = names.length ? names.length + ' 份' : '';
    if (!names.includes(selected)) selected = names[0];
    $('.files').innerHTML = names.map(name => `<li><button type="button" class="file-chip" data-file="${esc(name)}" aria-pressed="${name === selected}">${esc(name)}</button></li>`).join('');
    $('.adv-file-content').innerHTML = selected ? `<article class="cell is-editable"><div class="cell-name"><span>${esc(selected)}</span><button type="button" class="lab-btn is-quiet" data-edit>编辑</button></div><div class="cell-body"><pre>${esc(state.files[selected] || '空')}</pre></div></article>` : '';
    paintTask($('.task'), { tasks: config.tasks, index, doneText: esc(config.done), next: config.next, hint: config.tasks[index]?.hint });
    let actions = '';
    if (state.kind === 'jobs') {
      if (state.foreground !== null) actions += '<button type="button" class="lab-btn is-quiet" data-action="interrupt">Ctrl+C · 中断</button><button type="button" class="lab-btn is-quiet" data-action="suspend">Ctrl+Z · 暂停</button>';
      actions += '<button type="button" class="lab-btn" data-action="advance">推进模拟时间 10 秒</button>';
    } else if (id === 'env-source' && state.windowName === 'A' && index === 2) actions = '<button type="button" class="lab-btn" data-action="new-window">打开模拟新窗口</button>';
    $('.actions').innerHTML = actions; $('.actions').hidden = !actions;
    const busy = state.kind === 'jobs' && state.foreground !== null;
    input.readOnly = busy; input.setAttribute('aria-readonly', String(busy));
    input.placeholder = busy ? '前台正在运行 · Ctrl+C 或 Ctrl+Z' : '在这里输入命令，回车执行';
    $('form label').innerHTML = busy ? '<span class="t-meta">前台</span>' : '<span class="t-prompt">~/练习 $</span>';
    $('form button').disabled = busy;
    $('.chips').innerHTML = '试试：' + config.chips.map(command => `<code role="button" tabindex="0" data-command="${esc(command)}">${esc(command)}</code>`).join(' ');
  }
  function execute(text, initial = false) {
    if (!text.trim()) return;
    if (text === 'clear') { out.replaceChildren(); return; }
    print(text, 't-cmd');
    if (text === 'help') { print(config.help, 't-intro'); return; }
    last = config.run(state, text); print(last.stdout); print(last.stderr, 't-err');
    if (!initial) check(); render();
  }
  function action(name) {
    last = config.act(state, name); if (name === 'interrupt') print('^C'); if (name === 'suspend') print('^Z');
    print(last.stdout); print(last.stderr, 't-err'); check(); render(); input.focus({ preventScroll: true });
  }
  function reset() {
    state = config.create(); last = { status: 0, stdout: '', stderr: '', traces: [] }; index = 0; selected = null; editing = null;
    history.length = 0; historyPosition = 0; input.value = ''; out.replaceChildren(); $('.editor').hidden = true;
    $('.adv-files').open = false; $('.adv-source').open = false;
    for (const command of config.initial ?? []) execute(command, true);
    render();
  }
  $('form').addEventListener('submit', event => { event.preventDefault(); if (input.readOnly) return; const text = input.value.trim(); input.value = ''; if (!text) return; history.push(text); historyPosition = history.length; execute(text); input.focus({ preventScroll: true }); });
  root.addEventListener('click', event => {
    const command = event.target.closest('[data-command], .task-text code, .task-list code');
    if (command) { if (!input.readOnly) input.value = command.dataset.command ?? command.textContent; input.focus({ preventScroll: true }); return; }
    const button = event.target.closest('button'); if (!button) return;
    if (button.hasAttribute('data-reset')) reset();
    else if (button.hasAttribute('data-next')) jumpToHeading(config.next);
    else if (button.hasAttribute('data-hint')) { input.value = button.dataset.hint; input.focus({ preventScroll: true }); }
    else if (button.hasAttribute('data-action')) action(button.dataset.action);
    else if (button.hasAttribute('data-file')) { selected = button.dataset.file; render(); }
    else if (button.hasAttribute('data-edit') && selected) { editing = selected; $('.editor').hidden = false; $('.editor-head').innerHTML = '编辑 <code>' + esc(selected) + '</code>'; $('textarea').value = state.files[selected]; $('textarea').focus({ preventScroll: true }); }
    else if (button.hasAttribute('data-cancel')) { editing = null; $('.editor').hidden = true; }
    else if (button.hasAttribute('data-save') && editing) { state.files[editing] = $('textarea').value; editing = null; $('.editor').hidden = true; print('文件已保存；脚本结果需要重新生成。', 't-note'); render(); }
  });
  root.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('code[data-command]')) { event.preventDefault(); event.target.click(); }
    if (state.kind === 'jobs' && event.ctrlKey && state.foreground !== null && ['c', 'z'].includes(event.key.toLowerCase())) { event.preventDefault(); action(event.key.toLowerCase() === 'c' ? 'interrupt' : 'suspend'); }
  });
  input.addEventListener('keydown', event => {
    if (input.readOnly) return;
    if (event.key === 'ArrowUp' && historyPosition > 0) { event.preventDefault(); input.value = history[--historyPosition]; }
    else if (event.key === 'ArrowDown' && historyPosition < history.length) { event.preventDefault(); input.value = history[++historyPosition] ?? ''; }
    else if (event.key === 'l' && event.ctrlKey) { event.preventDefault(); out.replaceChildren(); }
    else if (event.key === 'Tab' && !event.shiftKey && input.value.trim()) {
      const match = input.value.match(/(?:^|\s)([^\s"']*)$/);
      if (!match) return;
      const word = match[1], first = input.value.trim() === word;
      const scripts = state.kind === 'environment' ? Object.keys(environmentPrograms).flatMap(n => [n, './' + n]) : state.kind === 'scripts' ? Object.keys(programs) : [];
      const pool = first ? ['sleep', 'jobs', 'bg', 'fg', 'kill', 'wait', 'pwd', 'printf', 'echo', 'export', 'unset', 'type', 'command', 'report', 'bash', 'cat', 'help', 'clear', ...scripts.filter(s => s.startsWith('./'))] : [...scripts, ...Object.keys(state.files)];
      const hits = [...new Set(pool)].filter(name => name.startsWith(word));
      if (hits.length === 1) {
        event.preventDefault();
        const text = first || !/\s/.test(hits[0]) ? hits[0] : '"' + hits[0].replace(/[\\"$`]/g, '\\$&') + '"';
        input.value = input.value.slice(0, input.value.length - word.length) + text + ' ';
      } else if (hits.length > 1) { event.preventDefault(); print(hits.join('  '), 't-note'); }
    }
  });
  reset();
}
