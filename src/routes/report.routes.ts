import { Router } from 'express';
import * as reportController from '../controllers/report.controller';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/monthly', reportController.monthly);
router.get('/yearly', reportController.yearly);
router.get('/summary', reportController.summary);
router.get('/export', reportController.exportReport);

export default router;
