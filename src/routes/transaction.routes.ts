import { Router } from 'express';
import * as transactionController from '../controllers/transaction.controller';
import { authenticate } from '../middleware/auth';
import { receiptUpload } from '../middleware/upload';
import { validateBody, validateQuery } from '../middleware/validate';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  updateTransactionSchema,
} from '../validators/transaction.validator';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listTransactionsQuerySchema), transactionController.list);
router.post(
  '/',
  receiptUpload.single('receipt'),
  validateBody(createTransactionSchema),
  transactionController.create
);
router.get('/:id', transactionController.getById);
router.patch('/:id', validateBody(updateTransactionSchema), transactionController.update);
router.delete('/:id', transactionController.remove);
router.post(
  '/:id/receipt',
  receiptUpload.single('receipt'),
  transactionController.uploadReceipt
);
router.get('/:id/receipt', transactionController.downloadReceipt);

export default router;
