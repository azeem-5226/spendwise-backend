import { Router } from 'express';
import * as recurringController from '../controllers/recurring.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createRecurringSchema, updateRecurringSchema } from '../validators/features.validator';

const router = Router();
router.use(authenticate);

router.get('/', recurringController.list);
router.post('/', validateBody(createRecurringSchema), recurringController.create);
router.post('/process-due', recurringController.processDue);
router.patch('/:id', validateBody(updateRecurringSchema), recurringController.update);
router.patch('/:id/toggle-pause', recurringController.togglePause);
router.delete('/:id', recurringController.remove);

export default router;
