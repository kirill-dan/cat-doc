import { useMemo, useState } from 'react';
import { copyText, highlightCode, languageLabel } from '../highlight';
import { useI18n } from '../i18n';
import Icon from './Icon';

/**
 * Renders a highlighted code block with a language label and a copy button.
 * @param props Source code and its language.
 * @returns A code block.
 */
const CodeBlock = ({ code, language }: { code: string; language: string }) => {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const html = useMemo(() => highlightCode(code, language), [code, language]);

  /**
   * Copies the code and shows a confirmation for a short time.
   * @returns Promise that resolves after copying.
   */
  const copy = async (): Promise<void> => {
    await copyText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return <div className="code-block">
    <div className="code-block-header">
      <span className="code-block-language">{languageLabel(language) || t('code.default')}</span>
      <button type="button" className={`code-copy ${copied ? 'copied' : ''}`} onClick={() => { void copy(); }}>
        <Icon name={copied ? 'check' : 'copy'} size={14} /><span>{copied ? t('code.copied') : t('code.copy')}</span>
      </button>
    </div>
    <pre><code className="hljs" dangerouslySetInnerHTML={{ __html: html }} /></pre>
  </div>;
};

export default CodeBlock;
