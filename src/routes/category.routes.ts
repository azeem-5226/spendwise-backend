import { Router } from 'express';
import * as categoryController from '../controllers/category.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createCategorySchema, updateCategorySchema } from '../validators/transaction.validator';

const router = Router();
router.use(authenticate);

router.get('/', categoryController.list);
router.post('/', validateBody(createCategorySchema), categoryController.create);
router.patch('/:id', validateBody(updateCategorySchema), categoryController.update);
router.delete('/:id', categoryController.remove);

export default router;
