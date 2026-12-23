import { Router } from 'express';
import * as analyticsController from '../controllers/analytics.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/dashboard', analyticsController.dashboard);
router.get('/monthly', analyticsController.monthly);
router.get('/yearly', analyticsController.yearly);
router.get('/categories', analyticsController.categories);
router.get('/comparison', analyticsController.comparison);

export default router;
