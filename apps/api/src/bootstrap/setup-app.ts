import { type INestApplication, HttpStatus, ValidationPipe, VersioningType } from '@nestjs/common';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { IDEMPOTENCY_HEADER, TENANT_HEADER } from '@zylvexa/contracts';
import cookieParser from 'cookie-parser';
import { type ValidationError } from 'class-validator';
import helmet from 'helmet';
import { AppConfigService } from '../config/app-config.service';
import { AppException } from '../common/errors/app.exception';

function flattenErrors(
  errors: ValidationError[],
  parent = '',
): { field: string; messages: string[] }[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = e.constraints ? [{ field, messages: Object.values(e.constraints) }] : [];
    return [...own, ...flattenErrors(e.children ?? [], field)];
  });
}

/** Shared HTTP setup for the real server and the e2e tests. */
export function setupApp(app: INestApplication): void {
  const config = app.get(AppConfigService);
  const express = app as NestExpressApplication;

  if (config.get('TRUST_PROXY')) express.set('trust proxy', 1);
  express.disable('x-powered-by');
  express.useBodyParser('json', { limit: '1mb' });
  express.useBodyParser('urlencoded', { limit: '1mb', extended: false });

  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) =>
      cb(null, !origin || config.get('CORS_ORIGINS').includes(origin)),
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      TENANT_HEADER,
      IDEMPOTENCY_HEADER,
      'x-request-id',
      'x-client-type',
    ],
    exposedHeaders: ['x-request-id', 'Idempotent-Replayed'],
    maxAge: 600,
  });

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      exceptionFactory: (errors) =>
        new AppException(
          'VALIDATION_ERROR',
          'Validation failed',
          HttpStatus.BAD_REQUEST,
          flattenErrors(errors),
        ),
    }),
  );
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED')) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Zylvexa Commerce API')
        .setDescription(
          'Multi-tenant commerce platform API. Tenant-scoped routes require `Authorization: Bearer <token>` and an `x-tenant-id` header.',
        )
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
  }
}
