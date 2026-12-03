// dotenv must be the very first import so process.env is ready before any module reads it.
import 'dotenv/config';
import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // In development any origin may call the API (handy for testing from your phone).
  // In production only the origins listed in FRONTEND_URL are allowed.
  const origins = (process.env.FRONTEND_URL ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({ origin: process.env.NODE_ENV === 'production' && origins.length ? origins : true });

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  const log = new Logger('Bootstrap');
  log.log(`FitCoach API running on http://localhost:${port}`);
  log.log(process.env.ANTHROPIC_API_KEY ? 'AI coach: enabled' : 'AI coach: disabled (set ANTHROPIC_API_KEY in .env to enable)');
}
bootstrap();
