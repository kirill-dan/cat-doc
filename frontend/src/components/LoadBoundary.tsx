import { lazy, useMemo, useRef, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useI18n } from '../i18n';
import Icon from './Icon';

type LoadBoundaryProps = {
  /** Text that says what could not be shown, for example "Could not load the relation graph". */
  message: string;
  /** Values that clear the error when they change, for example the page address. */
  resetKeys?: unknown[];
  /** Called before a retry, for example to load a lazy module again. */
  onRetry?: () => void;
  /** Centers the notice on the screen; used when the whole application failed. */
  fullPage?: boolean;
  children: ReactNode;
};

/**
 * Turns an unknown error into a short text for the notice.
 * @param error Caught error.
 * @returns Error text.
 */
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error ?? '');

/**
 * Shows a notice instead of a part of the page that failed to load or render, with buttons to try
 * again and to reload the page. The rest of the application keeps working.
 * @param props Notice text, reset keys, retry callback, layout and the guarded content.
 * @returns The content, or the notice after an error.
 */
const LoadBoundary = ({ message, resetKeys, onRetry, fullPage = false, children }: LoadBoundaryProps) => {
  const { t } = useI18n();
  return <ErrorBoundary
    resetKeys={resetKeys}
    fallbackRender={({ error, resetErrorBoundary }) => <div className={`load-failed ${fullPage ? 'full-page' : ''}`} role="alert">
      <Icon name="alert" size={18} />
      <div className="load-failed-body">
        <strong>{message}</strong>
        {errorText(error) && <span className="load-failed-error">{errorText(error)}</span>}
        <div className="load-failed-actions">
          <button type="button" className="button" onClick={() => { onRetry?.(); resetErrorBoundary(); }}>{t('load.retry')}</button>
          <button type="button" className="button secondary" onClick={() => window.location.reload()}>{t('load.reload')}</button>
        </div>
      </div>
    </div>}
  >
    {children}
  </ErrorBoundary>;
};

/**
 * Finds the module address in a dynamic import error. Chromium and Firefox put it at the end of
 * the message; Safari does not give it.
 * @param error Import error.
 * @returns Module address, or an empty string.
 */
const failedModuleUrl = (error: unknown): string => {
  const matches = errorText(error).match(/https?:\/\/[^\s'"]+/g);
  return matches ? matches[matches.length - 1] : '';
};

/**
 * Creates a lazy component that can be loaded again after its module failed to load, for
 * example after a network error or a deployment. Browsers remember a failed dynamic import of an
 * address, so a retry imports the failed address with a "retry" query parameter. The parameter is
 * not "t", because the Vite development server treats "t" as its hot update timestamp. Without a
 * known address the retry calls the loader again.
 * @param loader Module loader; must be declared outside the component so it stays the same.
 * @returns The lazy component and a function that prepares a new loading attempt.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const useRetryableLazy = <T extends ComponentType<any>>(loader: () => Promise<{ default: T }>): [LazyExoticComponent<T>, () => void] => {
  const [attempt, setAttempt] = useState(0);
  const failedUrl = useRef('');
  const Component = useMemo(() => lazy(async () => {
    const url = failedUrl.current;
    try {
      if (attempt > 0 && url) return await import(/* @vite-ignore */ `${url}${url.includes('?') ? '&' : '?'}retry=${Date.now()}`) as { default: T };
      return await loader();
    } catch (error) {
      failedUrl.current = failedModuleUrl(error) || url;
      throw error;
    }
  }), [loader, attempt]);
  return [Component, () => setAttempt((value) => value + 1)];
};

export default LoadBoundary;
