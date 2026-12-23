import { Router } from 'express';
import * as userController from '../controllers/user.controller';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  changePasswordSchema,
  deleteAccountSchema,
  updateProfileSchema,
  updateSettingsSchema,
} from '../validators/user.validator';

const router = Router();

router.use(authenticate);

router.get('/me', userController.getMe);
router.patch('/me', validateBody(updateProfileSchema), userController.updateMe);
router.patch('/change-password', validateBody(changePasswordSchema), userController.changePassword);
router.delete('/me', validateBody(deleteAccountSchema), userController.deleteMe);

router.get('/settings', userController.getSettings);
router.patch('/settings', validateBody(updateSettingsSchema), userController.updateSettings);

router.get('/sessions', userController.getSessions);
router.delete('/sessions/:sessionId', userController.revokeSession);

export default router;
