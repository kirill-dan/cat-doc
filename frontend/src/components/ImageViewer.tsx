import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import Icon from './Icon';

export type ViewerSource = { kind: 'image'; src: string; alt: string } | { kind: 'svg'; markup: string; alt: string };

const minScale = 0.1;
const maxScale = 12;

/**
 * Renders a full-screen viewer with zoom buttons, wheel zoom and drag to pan.
 * @param props Image source and close callback.
 * @returns The viewer overlay or nothing when no source is set.
 */
const ImageViewer = ({ source, onClose }: { source: ViewerSource | null; onClose: () => void }) => {
  const { t } = useI18n();
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const { scale } = view;
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  /**
   * Zooms around the viewport center while keeping the visible point in place.
   * @param factor Zoom multiplier.
   * @returns void
   */
  const zoomBy = useCallback((factor: number): void => {
    setView((current) => {
      const next = Math.min(maxScale, Math.max(minScale, current.scale * factor));
      const ratio = next / current.scale;
      return { scale: next, x: current.x * ratio, y: current.y * ratio };
    });
  }, []);

  /**
   * Fits the content into the viewport.
   * @returns void
   */
  const fit = useCallback((): void => {
    const stage = stageRef.current;
    const content = contentRef.current;
    if (!stage || !content) return;
    const width = content.offsetWidth || 1;
    const height = content.offsetHeight || 1;
    const next = Math.min(1, (stage.clientWidth - 48) / width, (stage.clientHeight - 48) / height);
    setView({ scale: Math.max(minScale, next), x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!source) return;
    setView({ scale: 1, x: 0, y: 0 });
    const timer = window.setTimeout(fit, 30);
    /**
     * Handles viewer keyboard shortcuts.
     * @param event Keyboard event.
     * @returns void
     */
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
      if (event.key === '+' || event.key === '=') zoomBy(1.25);
      if (event.key === '-') zoomBy(1 / 1.25);
      if (event.key === '0') fit();
    };
    window.addEventListener('keydown', handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [source, onClose, fit, zoomBy]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !source) return;
    /**
     * Zooms around the cursor on mouse wheel.
     * @param event Wheel event.
     * @returns void
     */
    const handleWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = stage.getBoundingClientRect();
      const pointX = event.clientX - rect.left - rect.width / 2;
      const pointY = event.clientY - rect.top - rect.height / 2;
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      setView((current) => {
        const next = Math.min(maxScale, Math.max(minScale, current.scale * factor));
        const ratio = next / current.scale;
        return { scale: next, x: pointX - (pointX - current.x) * ratio, y: pointY - (pointY - current.y) * ratio };
      });
    };
    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, [source]);

  if (!source) return null;

  /**
   * Starts dragging the image with the left mouse button.
   * @param event Pointer event.
   * @returns void
   */
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, y: event.clientY, offsetX: view.x, offsetY: view.y };
    setDragging(true);
  };

  /**
   * Moves the image while dragging.
   * @param event Pointer event.
   * @returns void
   */
  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const start = dragStart.current;
    if (!start) return;
    setView((current) => ({ ...current, x: start.offsetX + event.clientX - start.x, y: start.offsetY + event.clientY - start.y }));
  };

  /**
   * Stops dragging.
   * @returns void
   */
  const handlePointerUp = (): void => {
    dragStart.current = null;
    setDragging(false);
  };

  return <div className="viewer" role="dialog" aria-modal="true" aria-label={source.alt || t('viewer.label')}>
    <div className="viewer-toolbar">
      <span className="viewer-title">{source.alt}</span>
      <div className="viewer-controls">
        <button onClick={() => zoomBy(1 / 1.25)} title={t('viewer.zoomOut')} aria-label={t('viewer.zoomOut')}><Icon name="minus" /></button>
        <span className="viewer-scale">{Math.round(scale * 100)}%</span>
        <button onClick={() => zoomBy(1.25)} title={t('viewer.zoomIn')} aria-label={t('viewer.zoomIn')}><Icon name="plus" /></button>
        <button onClick={() => setView({ scale: 1, x: 0, y: 0 })} title={t('viewer.actual')} aria-label={t('viewer.actual')}>1:1</button>
        <button onClick={fit} title={t('viewer.fit')} aria-label={t('viewer.fit')}><Icon name="reset" /></button>
        <button onClick={onClose} title={t('viewer.close')} aria-label={t('viewer.close')}><Icon name="close" /></button>
      </div>
    </div>
    <div
      ref={stageRef}
      className={`viewer-stage ${dragging ? 'dragging' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={fit}
    >
      <div ref={contentRef} className="viewer-content" style={{ transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${scale})` }}>
        {source.kind === 'image'
          ? <img src={source.src} alt={source.alt} draggable={false} onLoad={fit} />
          : <div className="viewer-svg" dangerouslySetInnerHTML={{ __html: source.markup }} />}
      </div>
    </div>
  </div>;
};

export default ImageViewer;
