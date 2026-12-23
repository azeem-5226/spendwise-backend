import { NextFunction, Request, Response } from 'express';
import { REFRESH_COOKIE_NAME, CSRF_COOKIE_NAME } from '../middleware/csrf';
import { env } from '../config/env';
import * as userService from '../services/user.service';

export async function getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await userService.getUserProfile(req.user!.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await userService.updateUserProfile(req.user!.id, req.body);
    res.status(200).json({ success: true, data: { user } });
  } catch (error) {
    next(error);
  }
}

export async function changePassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await userService.changeUserPassword(
      req.user!.id,
      req.body.currentPassword,
      req.body.newPassword
    );
    res.status(200).json({
      success: true,
      message: 'Password changed successfully. Please sign in again.',
    });
  } catch (error) {
    next(error);
  }
}

export async function getSettings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const settings = await userService.getUserSettings(req.user!.id);
    res.status(200).json({ success: true, data: { settings } });
  } catch (error) {
    next(error);
  }
}

export async function updateSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const settings = await userService.updateUserSettings(req.user!.id, req.body);
    res.status(200).json({ success: true, data: { settings } });
  } catch (error) {
    next(error);
  }
}

export async function getSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sessions = await userService.listActiveSessions(req.user!.id);
    res.status(200).json({ success: true, data: { sessions } });
  } catch (error) {
    next(error);
  }
}

export async function revokeSession(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await userService.revokeUserSession(req.user!.id, String(req.params.sessionId));
    res.status(200).json({ success: true, message: 'Session revoked' });
  } catch (error) {
    next(error);
  }
}

export async function deleteMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await userService.deleteUserAccount(req.user!.id, req.body.password);
    const sameSite = env.COOKIE_SAME_SITE;
    const secure = env.COOKIE_SECURE || sameSite === 'none';
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite,
      path: '/api/v1/auth',
    });
    res.clearCookie(CSRF_COOKIE_NAME, {
      httpOnly: false,
      secure,
      sameSite,
      path: '/',
    });
    res.status(200).json({ success: true, message: 'Account deleted permanently' });
  } catch (error) {
    next(error);
  }
}
