import { useEffect, useRef } from 'react';
import { copyText, enhanceCodeBlocks, escapeHtml, flashCopied, type CodeLabels } from '../highlight';
import { useI18n, type Translate } from '../i18n';
import { attachmentLink } from '../routes';
import type { Page } from '../types';
import type { ViewerSource } from './ImageViewer';
import type { TocItem } from './PageToc';

type MarkdownArticleProps = {
  page: Page;
  hash: string;
  onLinkClick: (event: MouseEvent, anchor: HTMLAnchorElement) => void;
  onOpenViewer: (source: ViewerSource) => void;
  onHeadings: (items: TocItem[]) => void;
  /** Catalog path of the entity whose documentation is shown; images and files get addresses under it. */
  entityPath: string;
  /** Docs directory of the entity relative to the documentation root. */
  siteRoot: string;
};

const diagramCache = new Map<string, string>();
const zoomIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.35-4.35M11 8v6M8 11h6"/></svg>';

/**
 * Builds standalone SVG markup with explicit dimensions for the image viewer.
 * @param svg Rendered SVG element.
 * @returns SVG markup.
 */
const standaloneSvg = (svg: SVGSVGElement): string => {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const viewBox = svg.viewBox.baseVal;
  const width = viewBox && viewBox.width ? viewBox.width : svg.getBoundingClientRect().width;
  const height = viewBox && viewBox.height ? viewBox.height : svg.getBoundingClientRect().height;
  clone.setAttribute('width', String(Math.round(width)));
  clone.setAttribute('height', String(Math.round(height)));
  clone.style.removeProperty('width');
  clone.style.removeProperty('height');
  clone.style.maxWidth = 'none';
  return clone.outerHTML;
};

/**
 * Extracts a short readable message from a Kroki error response.
 * @param message Raw error text.
 * @returns Trimmed error message.
 */
const diagramErrorText = (message: string): string => message.trim().replace(/\s+\(exit code \d+\)\s*$/, '');

/**
 * Renders a Kroki diagram into its placeholder and shows a readable error with a retry button
 * when rendering fails.
 * @param container Diagram placeholder element.
 * @param signal Abort signal of the current page.
 * @param t Translate function.
 * @returns Promise that resolves after rendering.
 */
const renderDiagram = async (container: HTMLElement, signal: AbortSignal, t: Translate): Promise<void> => {
  const zoomButton = `<button type="button" class="diagram-zoom" data-diagram-zoom title="${escapeHtml(t('diagram.open'))}" aria-label="${escapeHtml(t('diagram.open'))}">${zoomIcon}</button>`;
  const type = container.dataset.diagramType ?? '';
  const source = container.dataset.source ?? '';
  const cacheKey = `${type}\n${source}`;
  const cached = diagramCache.get(cacheKey);
  if (cached) {
    container.innerHTML = `<div class="diagram-svg">${cached}</div>${zoomButton}`;
    container.classList.add('rendered');
    return;
  }
  container.classList.remove('failed', 'rendered');
  container.innerHTML = `<div class="diagram-loading"><span class="spinner"></span>${escapeHtml(t('diagram.rendering'))}</div>`;
  try {
    const response = await fetch(`/api/diagram/${encodeURIComponent(type)}`, { method: 'POST', body: source, signal });
    const text = await response.text();
    if (!response.ok) throw new Error(text || `HTTP ${response.status}`);
    diagramCache.set(cacheKey, text);
    container.innerHTML = `<div class="diagram-svg">${text}</div>${zoomButton}`;
    container.classList.add('rendered');
  } catch (reason) {
    if ((reason as Error).name === 'AbortError') return;
    container.classList.add('failed');
    container.innerHTML = `<div class="diagram-error"><strong>${escapeHtml(t('diagram.failed', { type: type.toUpperCase() }))}</strong><pre>${escapeHtml(diagramErrorText((reason as Error).message))}</pre><div class="diagram-error-actions"><button type="button" data-diagram-retry>${escapeHtml(t('diagram.retry'))}</button></div><details><summary>${escapeHtml(t('diagram.source'))}</summary><pre>${escapeHtml(source)}</pre></details></div>`;
  }
};

/**
 * Renders a documentation page and enhances it: diagrams, highlighted code with copy buttons,
 * zoomable images, scrollable tables, heading anchors and in-app link handling.
 * @param props Page, address hash and callbacks.
 * @returns The rendered Markdown body.
 */
const MarkdownArticle = ({ page, hash, onLinkClick, onOpenViewer, onHeadings, entityPath, siteRoot }: MarkdownArticleProps) => {
  const { t } = useI18n();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const scrolledPage = useRef<Page | null>(null);
  const callbacks = useRef({ onLinkClick, onOpenViewer, onHeadings });
  callbacks.current = { onLinkClick, onOpenViewer, onHeadings };

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const controller = new AbortController();
    const labels: CodeLabels = { copy: t('code.copy'), copied: t('code.copied'), failed: t('code.copyFailed'), code: t('code.default') };
    content.innerHTML = page.html;

    for (const image of content.querySelectorAll<HTMLImageElement>('img[src]')) {
      const link = attachmentLink(image.getAttribute('src') ?? '', page.path, siteRoot, entityPath);
      if (link?.kind === 'blocked') {
        image.removeAttribute('src');
        image.classList.add('image-blocked');
        image.title = t('attachment.blocked');
        continue;
      }
      if (link) image.src = link.url;
      image.loading = 'lazy';
      image.classList.add('zoomable');
      image.title = image.title || t('viewer.zoomHint');
    }
    for (const anchor of content.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const link = attachmentLink(anchor.getAttribute('href') ?? '', page.path, siteRoot, entityPath);
      if (!link) continue;
      if (link.kind === 'blocked') {
        anchor.removeAttribute('href');
        anchor.classList.add('link-blocked');
        anchor.setAttribute('aria-disabled', 'true');
        anchor.title = t('attachment.blocked');
        continue;
      }
      anchor.href = link.url;
      anchor.dataset.attachment = '';
      if (/\.(png|jpe?g|gif|svg|webp|avif|bmp|ico|pdf)$/i.test(link.url)) {
        anchor.target = '_blank';
        anchor.rel = 'noopener';
      }
    }
    for (const table of content.querySelectorAll('table')) {
      if (table.parentElement?.classList.contains('table-wrap')) continue;
      const wrapper = document.createElement('div');
      wrapper.className = 'table-wrap';
      table.replaceWith(wrapper);
      wrapper.append(table);
    }
    const headings = [...content.querySelectorAll<HTMLElement>('h2[id], h3[id]')]
      .map((heading) => ({ id: heading.id, text: (heading.textContent ?? '').trim(), level: Number(heading.tagName.slice(1)) }))
      .filter((heading) => heading.text);
    callbacks.current.onHeadings(headings);
    for (const heading of content.querySelectorAll<HTMLElement>('h2[id], h3[id], h4[id]')) {
      const link = document.createElement('a');
      link.className = 'heading-anchor';
      link.href = `#${heading.id}`;
      link.setAttribute('aria-label', t('heading.anchor'));
      link.title = t('heading.anchor');
      link.textContent = '#';
      heading.append(link);
    }
    enhanceCodeBlocks(content, labels);
    content.querySelectorAll<HTMLElement>('.catdoc-diagram[data-diagram-type]').forEach((diagram) => { void renderDiagram(diagram, controller.signal, t); });

    /**
     * Handles clicks on copy buttons, diagrams, images and links inside the article.
     * @param event Click event.
     * @returns void
     */
    const handleClick = (event: MouseEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const copyButton = target.closest<HTMLElement>('[data-copy-code]');
      if (copyButton) {
        const code = copyButton.closest('.code-block')?.querySelector('pre')?.textContent ?? '';
        copyText(code).then(() => flashCopied(copyButton, true, labels), () => flashCopied(copyButton, false, labels));
        return;
      }
      const retry = target.closest('[data-diagram-retry]');
      if (retry) {
        const diagram = retry.closest<HTMLElement>('.catdoc-diagram');
        if (diagram) void renderDiagram(diagram, controller.signal, t);
        return;
      }
      const diagram = target.closest<HTMLElement>('.catdoc-diagram.rendered');
      if (diagram && !target.closest('a')) {
        const svg = diagram.querySelector('svg');
        if (svg) callbacks.current.onOpenViewer({ kind: 'svg', markup: standaloneSvg(svg), alt: t('viewer.diagram') });
        return;
      }
      if (target instanceof HTMLImageElement && target.classList.contains('zoomable') && !target.closest('a')) {
        callbacks.current.onOpenViewer({ kind: 'image', src: target.currentSrc || target.src, alt: target.alt });
        return;
      }
      const anchorElement = target.closest<HTMLAnchorElement>('a[href]');
      if (anchorElement) callbacks.current.onLinkClick(event, anchorElement);
    };
    content.addEventListener('click', handleClick);
    return () => {
      content.removeEventListener('click', handleClick);
      controller.abort();
    };
  }, [page, t, entityPath, siteRoot]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const pageChanged = scrolledPage.current !== page;
    scrolledPage.current = page;
    let anchor = '';
    try {
      anchor = decodeURIComponent(hash.replace(/^#/, ''));
    } catch {
      anchor = hash.replace(/^#/, '');
    }
    const target = anchor ? content.querySelector(`#${CSS.escape(anchor)}`) ?? content.querySelector(`[name="${CSS.escape(anchor)}"]`) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else if (pageChanged) window.scrollTo({ top: 0 });
  }, [page, hash]);

  return <div className="rendered-markdown" ref={contentRef} />;
};

export default MarkdownArticle;
