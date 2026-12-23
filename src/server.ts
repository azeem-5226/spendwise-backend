import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { startScheduledJobs, stopScheduledJobs } from './jobs/recurring.job';
import { ensureUploadDir } from './middleware/upload';

async function bootstrap() {
  ensureUploadDir();
  await connectDatabase();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'SpendWise backend listening');
  });

  startScheduledJobs();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down SpendWise backend');
    stopScheduledJobs();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start SpendWise backend');
  process.exit(1);
});
