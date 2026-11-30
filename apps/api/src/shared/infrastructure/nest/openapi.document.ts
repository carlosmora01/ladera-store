import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/** El documento OpenAPI de la app. El servidor es relativo: sirve igual en el sitio y en el dominio del API. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Ladera Store API')
    .setDescription('Single-origin coffee store: catalog, quotes, payments and orders.')
    .setVersion('1.0')
    .addServer('/')
    .build();
  return SwaggerModule.createDocument(app, config);
}
