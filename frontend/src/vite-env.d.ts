/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

declare module 'swagger-ui-react' {
  import type { ComponentType } from 'react';

  type SwaggerUIProps = {
    url?: string;
    spec?: object | string;
    docExpansion?: 'list' | 'full' | 'none';
    defaultModelsExpandDepth?: number;
    deepLinking?: boolean;
    tryItOutEnabled?: boolean;
    displayRequestDuration?: boolean;
    filter?: boolean | string;
    persistAuthorization?: boolean;
  };

  const SwaggerUI: ComponentType<SwaggerUIProps>;
  export default SwaggerUI;
}
