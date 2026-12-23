import { Router } from 'express';
import * as transactionController from '../controllers/transaction.controller';
import { authenticate } from '../middleware/auth';
import { receiptUpload } from '../middleware/upload';
import { validateBody, validateQuery } from '../middleware/validate';
import { createTransactionSchema, listTransactionsQuerySchema } from '../validators/transaction.validator';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listTransactionsQuerySchema), transactionController.listIncome);
router.post(
  '/',
  receiptUpload.single('receipt'),
  validateBody(createTransactionSchema),
  transactionController.createIncome
);

export default router;
