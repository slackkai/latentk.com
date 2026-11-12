import { escapeHtml as esc } from './frame.js';

// Shared by Git and command-line playgrounds. Text arguments are trusted, rendered
// lesson HTML; user-controlled commands and labels are escaped here.
export function paintTask(element, { tasks, index, doneText = '', next, nextLabel = '下一课 →', hint, hintDisabled = false, hintTitle = '把提示命令填进终端', extra = '' }) {
  if (!tasks.length) { element.hidden = true; return; }
  element.hidden = false;
  const listOpen = element.querySelector('.task-list')?.open ?? false;
  const done = index >= tasks.length;
  element.classList.toggle('is-done', done);
  element.innerHTML = `
    <span class="task-count">${done ? '✓' : `任务 <b>${index + 1}</b>/${tasks.length}`}</span>
    <p class="task-text" role="status">${done ? `<span class="stamp">本课完成</span>${doneText}` : tasks[index].text}</p>
    ${done && next
      ? `<button type="button" class="lab-btn is-quiet" data-next="${esc(next)}" title="跳到正文里的下一课">${esc(nextLabel)}</button>`
      : hint
        ? `<button type="button" class="lab-btn is-quiet" data-hint="${esc(hint)}" title="${esc(hintTitle)}"${hintDisabled ? ' disabled' : ''}>提示</button>`
        : '<span></span>'}
    <div class="task-dots" aria-hidden="true">${tasks.map((_, i) => `<i class="${i < index ? 'done' : i === index ? 'now' : ''}"></i>`).join('')}</div>
    <details class="task-list"${listOpen ? ' open' : ''}><summary>全部任务</summary><ol>${tasks.map((task, i) => `<li class="${i < index ? 'done' : i === index ? 'now' : ''}">${task.text}</li>`).join('')}</ol></details>
    ${extra}`;
}
