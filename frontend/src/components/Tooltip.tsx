import { useEffect, useLayoutEffect, useRef, useState } from 'react';

type TooltipTarget = HTMLElement | SVGElement;
type TooltipState = { text: string; anchor: DOMRect };

// Distance between the element and the tooltip, and the minimal gap to the window edge, in pixels.
const offset = 6;
const edgeGap = 8;

/**
 * Moves the title attribute of an element to data-tooltip, so the browser no longer shows its
 * own tooltip after a delay. An element without an accessible name gets the text as aria-label,
 * because screen readers used the title as the name.
 * @param element Element with a title attribute.
 * @returns void
 */
const adoptTitle = (element: TooltipTarget): void => {
  const title = element.getAttribute('title');
  if (title === null) return;
  element.removeAttribute('title');
  if (!title.trim()) {
    delete element.dataset.tooltip;
    return;
  }
  element.dataset.tooltip = title;
  if (!element.hasAttribute('aria-label') && !element.hasAttribute('aria-labelledby') && !element.textContent?.trim()) {
    element.setAttribute('aria-label', title);
  }
};

/**
 * Moves the titles of an element and of everything inside it to data-tooltip.
 * @param root Element to process.
 * @returns void
 */
const adoptTitles = (root: Element): void => {
  if (root instanceof HTMLElement || root instanceof SVGElement) adoptTitle(root);
  root.querySelectorAll<TooltipTarget>('[title]').forEach(adoptTitle);
};

/**
 * Finds the element whose tooltip applies to an event target.
 * @param target Event target.
 * @returns Element with a tooltip, or null.
 */
const tooltipTarget = (target: EventTarget | null): TooltipTarget | null => {
  if (!(target instanceof Element)) return null;
  const element = target.closest('[data-tooltip], [title]');
  return element instanceof HTMLElement || element instanceof SVGElement ? element : null;
};

/**
 * Shows tooltips instantly instead of the delayed browser tooltips. It takes over every title
 * attribute on the page, current and future, and shows the text next to the hovered or focused
 * element: below it, or above when there is no room below, always inside the window.
 * @returns The tooltip, or nothing when no element is hovered.
 */
const Tooltip = () => {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let current: TooltipTarget | null = null;
    adoptTitles(document.body);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes' && record.target instanceof Element) adoptTitle(record.target as TooltipTarget);
        record.addedNodes.forEach((added) => { if (added instanceof Element) adoptTitles(added); });
      }
      // Drop the records caused by moving the titles above.
      observer.takeRecords();
      if (current) {
        const text = current.dataset.tooltip ?? '';
        if (!current.isConnected || !text) hide();
        else setTip({ text, anchor: current.getBoundingClientRect() });
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });

    /**
     * Shows the tooltip of an element.
     * @param element Element with a tooltip.
     * @returns void
     */
    const show = (element: TooltipTarget): void => {
      adoptTitle(element);
      const text = element.dataset.tooltip ?? '';
      if (!text) {
        hide();
        return;
      }
      current = element;
      setTip({ text, anchor: element.getBoundingClientRect() });
    };

    /**
     * Hides the tooltip.
     * @returns void
     */
    const hide = (): void => {
      current = null;
      setTip(null);
    };

    /**
     * Shows the tooltip of the element under the mouse pointer.
     * @param event Pointer event.
     * @returns void
     */
    const handleOver = (event: PointerEvent): void => {
      if (event.pointerType === 'touch') return;
      const element = tooltipTarget(event.target);
      if (element === current) return;
      if (element) show(element);
      else hide();
    };

    /**
     * Hides the tooltip when the pointer leaves the window.
     * @param event Pointer event.
     * @returns void
     */
    const handleOut = (event: PointerEvent): void => {
      if (!event.relatedTarget) hide();
    };

    /**
     * Shows the tooltip of the element that received keyboard focus.
     * @param event Focus event.
     * @returns void
     */
    const handleFocus = (event: FocusEvent): void => {
      const element = tooltipTarget(event.target);
      if (element && element instanceof HTMLElement && element.matches(':focus-visible')) show(element);
    };

    /**
     * Hides the tooltip with the Escape key.
     * @param event Keyboard event.
     * @returns void
     */
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', handleOver);
    document.addEventListener('pointerout', handleOut);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', handleFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', handleKey);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerover', handleOver);
      document.removeEventListener('pointerout', handleOut);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', handleFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useLayoutEffect(() => {
    const element = tipRef.current;
    if (!tip || !element) {
      setPosition(null);
      return;
    }
    const { width, height } = element.getBoundingClientRect();
    const below = tip.anchor.bottom + offset;
    const top = below + height + edgeGap <= window.innerHeight ? below : Math.max(edgeGap, tip.anchor.top - offset - height);
    const centered = tip.anchor.left + tip.anchor.width / 2 - width / 2;
    const left = Math.min(Math.max(edgeGap, centered), Math.max(edgeGap, window.innerWidth - width - edgeGap));
    setPosition({ left, top });
  }, [tip]);

  if (!tip) return null;
  return <div
    ref={tipRef}
    className="app-tooltip"
    role="tooltip"
    style={position ? { left: position.left, top: position.top } : { left: 0, top: 0, visibility: 'hidden' }}
  >
    {tip.text}
  </div>;
};

export default Tooltip;
