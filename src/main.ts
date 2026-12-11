import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { origenesPermitidos } from './config/env.js';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import { ApiResponseInterceptor } from './common/api-response.interceptor.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Render pone un proxy delante: así req.ip es la IP real (límite de intentos).
  app.set('trust proxy', 1);
  app.use(helmet());

  app.useGlobalFilters(new ApiExceptionFilter(app.get(HttpAdapterHost)));
  app.useGlobalInterceptors(new ApiResponseInterceptor());

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));

  const origenes = origenesPermitidos(process.env.FRONTEND_URL);
  if (origenes.length === 0) {
    Logger.warn('FRONTEND_URL vacío: CORS bloquea a cualquier navegador', 'Bootstrap');
  }
  app.enableCors({
    origin: origenes,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  const port = process.env.PORT || 3000;
  await app.listen(port);
  Logger.log(`SIPAE API escuchando en el puerto ${port}`, 'Bootstrap');
}
void bootstrap();