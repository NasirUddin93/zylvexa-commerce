import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { setupApp } from './bootstrap/setup-app';
import { AppConfigService } from './config/app-config.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  setupApp(app);
  const port = app.get(AppConfigService).get('API_PORT');
  await app.listen(port, '0.0.0.0');
  app.get(Logger).log(`Zylvexa API listening on http://localhost:${port}/api (docs: /api/docs)`);
}

void bootstrap();
