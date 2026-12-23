import { Router } from 'express';
import * as savingsController from '../controllers/savings.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  contributeSavingsSchema,
  createSavingsGoalSchema,
  updateSavingsGoalSchema,
} from '../validators/features.validator';

const router = Router();
router.use(authenticate);

router.get('/', savingsController.list);
router.post('/', validateBody(createSavingsGoalSchema), savingsController.create);
router.post('/:id/contribute', validateBody(contributeSavingsSchema), savingsController.contribute);
router.patch('/:id', validateBody(updateSavingsGoalSchema), savingsController.update);
router.delete('/:id', savingsController.remove);

export default router;
