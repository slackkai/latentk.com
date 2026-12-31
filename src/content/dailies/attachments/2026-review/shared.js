/**
 * 2026 年度总结交互页共用工具：
 * 1. 从父页面借用 @font-face（霞鹜文楷），保证嵌入页与正文排版一致；
 * 2. 提供转义和 reduced-motion 判断。
 */
export function borrowFonts() {
  let parentDoc;
  try {
    parentDoc = window.parent !== window ? window.parent.document : null;
  } catch {
    return;
  }
  if (!parentDoc) return;
  const rules = [];
  const absolute = (text, base) =>
    text.replace(/url\((['"]?)([^'")]+)\1\)/g, (match, _quote, url) =>
      /^(data:|https?:|blob:)/.test(url) ? match : `url("${new URL(url, base).href}")`
    );
  const collect = (list, base) => {
    for (const rule of list) {
      if (rule.type === 5) rules.push(absolute(rule.cssText, base));
      else if (rule.type === 3 && rule.styleSheet) {
        try {
          collect(rule.styleSheet.cssRules, rule.styleSheet.href ?? base);
        } catch {
          /* ignore cross-origin */
        }
      } else if (rule.cssRules) collect(rule.cssRules, base);
    }
  };
  for (const sheet of parentDoc.styleSheets) {
    try {
      collect(sheet.cssRules, sheet.href ?? parentDoc.baseURI);
    } catch {
      /* ignore cross-origin */
    }
  }
  if (!rules.length) return;
  const style = document.createElement('style');
  style.dataset.borrowed = 'fonts';
  style.textContent = rules.join('\n');
  document.head.append(style);
}

export const prefersReducedMotion = () =>
  Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
