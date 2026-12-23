import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { corsMiddleware } from './config/cors';
import { logger } from './config/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { globalRateLimiter } from './middleware/rateLimit';
import analyticsRoutes from './routes/analytics.routes';
import authRoutes from './routes/auth.routes';
import budgetRoutes from './routes/budget.routes';
import categoryRoutes from './routes/category.routes';
import incomeRoutes from './routes/income.routes';
import notificationRoutes from './routes/notification.routes';
import recurringRoutes from './routes/recurring.routes';
import reportRoutes from './routes/report.routes';
import savingsRoutes from './routes/savings.routes';
import transactionRoutes from './routes/transaction.routes';
import userRoutes from './routes/user.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(corsMiddleware);
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(globalRateLimiter);

  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      logger.info(
        {
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
          userId: req.user?.id,
        },
        'HTTP request'
      );
    });
    next();
  });

  app.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      service: 'spendwise-backend',
      status: 'running',
      health: '/health',
      apiBase: '/api/v1',
    });
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({
      success: true,
      service: 'spendwise-backend',
      status: 'healthy',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', userRoutes);
  app.use('/api/v1/categories', categoryRoutes);
  app.use('/api/v1/transactions', transactionRoutes);
  app.use('/api/v1/income', incomeRoutes);
  app.use('/api/v1/budgets', budgetRoutes);
  app.use('/api/v1/analytics', analyticsRoutes);
  app.use('/api/v1/savings-goals', savingsRoutes);
  app.use('/api/v1/recurring', recurringRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/notifications', notificationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
