import { Router } from 'express';
import * as budgetController from '../controllers/budget.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createBudgetSchema, updateBudgetSchema } from '../validators/transaction.validator';

const router = Router();
router.use(authenticate);

router.get('/', budgetController.list);
router.post('/', validateBody(createBudgetSchema), budgetController.create);
router.get('/:id', budgetController.getById);
router.patch('/:id', validateBody(updateBudgetSchema), budgetController.update);
router.delete('/:id', budgetController.remove);

export default router;
