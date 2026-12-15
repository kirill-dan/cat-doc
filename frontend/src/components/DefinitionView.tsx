import { Suspense, useEffect, useState } from 'react';
import { specString } from '../catalog';
import { useI18n } from '../i18n';
import type { Entity } from '../types';
import CodeBlock from './CodeBlock';
import LoadBoundary, { useRetryableLazy } from './LoadBoundary';

/**
 * Loads the Swagger UI module.
 * @returns The Swagger UI module.
 */
const loadSwaggerView = () => import('./SwaggerView');

/**
 * Detects the language of an API contract source for highlighting.
 * @param source Contract text.
 * @param type API type from the catalog.
 * @returns Highlight language.
 */
const contractLanguage = (source: string, type: string): string => {
  if (type === 'graphql') return 'graphql';
  if (type === 'grpc') return 'plaintext';
  return /^\s*[{[]/.test(source) ? 'json' : 'yaml';
};

/**
 * Renders the API contract tab: interactive Swagger UI for OpenAPI and highlighted source for
 * other contract types.
 * @param props API entity.
 * @returns Contract view.
 */
const DefinitionView = ({ entity }: { entity: Entity }) => {
  const { t } = useI18n();
  const type = specString(entity, 'type').toLowerCase();
  const isOpenApi = type === 'openapi' || type === 'swagger';
  const [mode, setMode] = useState<'ui' | 'source'>(isOpenApi ? 'ui' : 'source');
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [SwaggerView, retrySwaggerView] = useRetryableLazy(loadSwaggerView);
  const definitionUrl = `/api/definition?entity=${encodeURIComponent(entity.ref)}`;
  const definitionSpec = entity.spec?.definition;
  const declared = typeof definitionSpec === 'object' && definitionSpec !== null ? (definitionSpec as Record<string, unknown>)['$text'] : '';
  const externalUrl = typeof declared === 'string' && /^https?:\/\//i.test(declared) ? declared : '';

  useEffect(() => {
    setMode(isOpenApi ? 'ui' : 'source');
    setSource(null);
    setError('');
  }, [entity.ref, isOpenApi]);

  useEffect(() => {
    if (mode !== 'source' || source !== null) return;
    const controller = new AbortController();
    fetch(definitionUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.text()).trim() || `HTTP ${response.status}`);
        return response.text();
      })
      .then(setSource)
      .catch((reason: Error) => { if (reason.name !== 'AbortError') setError(reason.message); });
    return () => controller.abort();
  }, [mode, source, definitionUrl]);

  return <section className="definition-view">
    <div className="definition-toolbar">
      <div className="definition-type"><span className="kind-badge kind-api">{type || 'API'}</span>{externalUrl && <a href={externalUrl} target="_blank" rel="noreferrer">{externalUrl}</a>}</div>
      {isOpenApi && <div className="segmented" role="radiogroup" aria-label={t('definition.view')}>
        <button role="radio" aria-checked={mode === 'ui'} className={mode === 'ui' ? 'active' : ''} onClick={() => setMode('ui')}>{t('definition.interactive')}</button>
        <button role="radio" aria-checked={mode === 'source'} className={mode === 'source' ? 'active' : ''} onClick={() => setMode('source')}>{t('definition.source')}</button>
      </div>}
    </div>
    {mode === 'ui' && isOpenApi
      ? <LoadBoundary message={t('load.swaggerFailed')} onRetry={retrySwaggerView} resetKeys={[entity.ref]}>
        <Suspense fallback={<div className="loading-block">{t('definition.loadingUi')}</div>}><SwaggerView url={definitionUrl} /></Suspense>
      </LoadBoundary>
      : error ? <div className="notice">{t('definition.error', { error })}</div>
        : source === null ? <div className="loading-block">{t('definition.loading')}</div>
          : <CodeBlock code={source} language={contractLanguage(source, type)} />}
  </section>;
};

export default DefinitionView;
