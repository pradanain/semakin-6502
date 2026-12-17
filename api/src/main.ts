import { shouldEnableSwagger } from '@core/config/swagger.config';
import { ValidationPipe, LogLevel } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpExceptionFilter } from '@shared/filters/http-exception.filter';
import { LoggingInterceptor } from '@shared/interceptors/logging.interceptor';
import cookieParser from 'cookie-parser';
import { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());
  app.use(helmet());

  // Basic double-submit CSRF check for cookie-based sessions.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const method = (req.method || '').toUpperCase();
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return next();

    const authHeader = req.headers.authorization;
    if (
      authHeader &&
      typeof authHeader === 'string' &&
      authHeader.toLowerCase().startsWith('bearer ')
    ) {
      return next();
    }

    const jwtCookie = req.cookies?.token;
    const csrfCookie = req.cookies?.csrf_token;
    const csrfHeader =
      (req.headers['x-csrf-token'] as string | undefined) ||
      (req.headers['x-xsrf-token'] as string | undefined);

    if (!jwtCookie) return next(); // unauthenticated request; skip

    if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
      return res.status(403).json({ message: 'Invalid CSRF token' });
    }

    return next();
  });

  const configService = app.get(ConfigService);
  const isProd = configService.get<string>('NODE_ENV') === 'production';
  const logLevels: LogLevel[] = isProd
    ? ['log', 'warn', 'error']
    : ['log', 'warn', 'error', 'debug', 'verbose'];
  app.useLogger(logLevels);
  const origins = (configService.get<string>('CORS_ORIGIN') || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.useGlobalFilters(new HttpExceptionFilter());

  await app.enableCors(
    origins.length ? { origin: origins, credentials: true } : { credentials: true }
  );
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new LoggingInterceptor());
  if (shouldEnableSwagger(configService)) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('SEMAKIN 6502 API')
      .setDescription('API documentation')
      .setVersion('1.0')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);
  }
  const port = configService.get<number>('PORT') || 3000;
  await app.listen(port);
}
bootstrap();
