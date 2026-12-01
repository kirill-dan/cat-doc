import hljs from 'highlight.js/lib/common';

const languageAliases: Record<string, string> = {
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  yml: 'yaml',
  js: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  jsx: 'javascript',
  golang: 'go',
  psql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  html: 'xml',
  jsonc: 'json',
  json5: 'json',
  text: 'plaintext',
  txt: 'plaintext',
};

const languageTitles: Record<string, string> = {
  bash: 'Bash',
  go: 'Go',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  json: 'JSON',
  yaml: 'YAML',
  sql: 'SQL',
  xml: 'XML',
  css: 'CSS',
  python: 'Python',
  java: 'Java',
  kotlin: 'Kotlin',
  php: 'PHP',
  ruby: 'Ruby',
  rust: 'Rust',
  csharp: 'C#',
  cpp: 'C++',
  c: 'C',
  ini: 'INI',
  diff: 'Diff',
  markdown: 'Markdown',
  graphql: 'GraphQL',
  plaintext: 'Text',
  http: 'HTTP',
  dockerfile: 'Dockerfile',
  nginx: 'Nginx',
  makefile: 'Makefile',
};

/**
 * Escapes text for safe insertion into HTML.
 * @param value Raw text.
 * @returns Escaped text.
 */
export const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/**
 * Resolves a fence language to a highlight.js language name.
 * @param language Language from the code fence.
 * @returns Supported language name or an empty string.
 */
export const resolveLanguage = (language: string): string => {
  const normalized = language.trim().toLowerCase();
  const name = languageAliases[normalized] ?? normalized;
  return name && hljs.getLanguage(name) ? name : '';
};

/**
 * Returns a readable label for a fence language.
 * @param language Language from the code fence.
 * @returns Language label, or an empty string when no language was given.
 */
export const languageLabel = (language: string): string => {
  const normalized = language.trim().toLowerCase();
  if (!normalized) return '';
  const name = languageAliases[normalized] ?? normalized;
  return languageTitles[name] ?? normalized.toUpperCase();
};

/**
 * Highlights source code as HTML.
 * @param code Source code.
 * @param language Language from the code fence.
 * @returns Highlighted HTML.
 */
export const highlightCode = (code: string, language: string): string => {
  const name = resolveLanguage(language);
  if (!name || name === 'plaintext') return escapeHtml(code);
  try {
    return hljs.highlight(code, { language: name, ignoreIllegals: true }).value;
  } catch {
    return escapeHtml(code);
  }
};

/**
 * Copies text to the clipboard with a fallback for insecure contexts.
 * @param text Text to copy.
 * @returns Promise that resolves after copying.
 */
export const copyText = async (text: string): Promise<void> => {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
};

const copyIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg>';
const checkIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';

/** Interface texts used in code block markup. */
export type CodeLabels = { copy: string; copied: string; failed: string; code: string };

/**
 * Shows a short "copied" state on a copy button.
 * @param button Copy button element.
 * @param ok Whether copying succeeded.
 * @param labels Interface texts.
 * @returns void
 */
export const flashCopied = (button: HTMLElement, ok: boolean, labels: CodeLabels): void => {
  button.classList.toggle('copied', ok);
  button.innerHTML = `${ok ? checkIcon : copyIcon}<span>${escapeHtml(ok ? labels.copied : labels.failed)}</span>`;
  window.setTimeout(() => {
    button.classList.remove('copied');
    button.innerHTML = `${copyIcon}<span>${escapeHtml(labels.copy)}</span>`;
  }, 1600);
};

/**
 * Wraps rendered Markdown code blocks with a header that shows the language and a copy button,
 * and applies syntax highlighting.
 * @param root Element with rendered Markdown.
 * @param labels Interface texts.
 * @returns void
 */
export const enhanceCodeBlocks = (root: HTMLElement, labels: CodeLabels): void => {
  for (const pre of root.querySelectorAll<HTMLPreElement>('pre')) {
    if (pre.parentElement?.classList.contains('code-block')) continue;
    const code = pre.querySelector('code');
    const language = [...(code?.classList ?? [])].find((name) => name.startsWith('language-'))?.slice('language-'.length) ?? '';
    const source = (code ?? pre).textContent ?? '';
    if (code) {
      code.innerHTML = highlightCode(source.replace(/\n$/, ''), language);
      code.classList.add('hljs');
    }
    const wrapper = document.createElement('div');
    wrapper.className = 'code-block';
    const header = document.createElement('div');
    header.className = 'code-block-header';
    const label = languageLabel(language);
    header.innerHTML = `<span class="code-block-language">${escapeHtml(label || labels.code)}</span><button type="button" class="code-copy" data-copy-code>${copyIcon}<span>${escapeHtml(labels.copy)}</span></button>`;
    pre.replaceWith(wrapper);
    wrapper.append(header, pre);
  }
};
