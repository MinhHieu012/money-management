import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: rely on the real environment.
  }

  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const origins = (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim());
  app.enableCors({
    origin: origins.includes('*') ? true : origins,
    // Lets a client on another origin read the name of a downloaded file.
    exposedHeaders: ['Content-Disposition'],
  });

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Money Management API')
      .setDescription(
        'REST API for personal income, expense, budget and reminder tracking. ' +
          'Amounts are integers in VND; dates are local calendar dates (YYYY-MM-DD).',
      )
      .setVersion('1.0')
      .build(),
  );
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  new Logger('Bootstrap').log(
    `API on http://localhost:${port}/api/v1 - docs on http://localhost:${port}/api/docs`,
  );
}

void bootstrap();
