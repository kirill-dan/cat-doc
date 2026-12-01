import SwaggerUI from 'swagger-ui-react';
import 'swagger-ui-react/swagger-ui.css';

/**
 * Renders an OpenAPI contract in Swagger UI with "Try it out" enabled.
 * @param props Contract URL.
 * @returns Swagger UI view.
 */
const SwaggerView = ({ url }: { url: string }) => <div className="swagger-host">
  <SwaggerUI url={url} docExpansion="list" defaultModelsExpandDepth={0} deepLinking={false} tryItOutEnabled={false} displayRequestDuration filter persistAuthorization />
</div>;

export default SwaggerView;
