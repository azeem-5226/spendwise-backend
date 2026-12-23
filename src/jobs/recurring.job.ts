import cron, { ScheduledTask } from 'node-cron';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { processDueRecurringTransactions } from '../services/recurring.service';

let recurringTask: ScheduledTask | null = null;

export function startScheduledJobs(): void {
  if (!env.ENABLE_CRON_JOBS || env.NODE_ENV === 'test') {
    return;
  }

  // Run every hour at minute 5 to process due recurring transactions & reminders idempotently
  recurringTask = cron.schedule('5 * * * *', async () => {
    try {
      const result = await processDueRecurringTransactions(new Date());
      if (result.generatedCount > 0) {
        logger.info({ generatedCount: result.generatedCount }, 'Processed due recurring transactions');
      }
    } catch (error) {
      logger.error({ err: error }, 'Recurring transaction cron job failed');
    }
  });

  logger.info('Scheduled background jobs initialized');
}

export function stopScheduledJobs(): void {
  if (recurringTask) {
    recurringTask.stop();
    recurringTask = null;
  }
}
