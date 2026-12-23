import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { CSRF_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../middleware/csrf';
import * as authService from '../services/auth.service';
import { AppError } from '../utils/appError';

function setAuthCookies(
  res: Response,
  refreshToken: string,
  refreshExpiresAt: Date,
  csrfToken: string
): void {
  const sameSite = env.COOKIE_SAME_SITE;
  const secure = env.COOKIE_SECURE || sameSite === 'none';

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/api/v1/auth',
    expires: refreshExpiresAt,
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure,
    sameSite,
    path: '/',
    expires: refreshExpiresAt,
  });
}

function clearAuthCookies(res: Response): void {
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
}

function extractContext(req: Request): authService.SessionContext {
  return {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip || req.socket.remoteAddress,
  };
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.registerUser(req.body, extractContext(req));
    setAuthCookies(res, result.refreshToken, result.refreshExpiresAt, result.csrfToken);
    res.status(201).json({
      success: true,
      data: {
        accessToken: result.accessToken,
        csrfToken: result.csrfToken,
        user: result.user,
        ...(result.verificationTokenPreview
          ? { verificationTokenPreview: result.verificationTokenPreview }
          : {}),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await authService.loginUser(req.body, extractContext(req));
    setAuthCookies(res, result.refreshToken, result.refreshExpiresAt, result.csrfToken);
    res.status(200).json({
      success: true,
      data: {
        accessToken: result.accessToken,
        csrfToken: result.csrfToken,
        user: result.user,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawRefreshToken) {
      throw new AppError('Refresh token cookie is missing', 401, 'REFRESH_MISSING');
    }

    const result = await authService.rotateRefreshToken(rawRefreshToken, extractContext(req));
    setAuthCookies(res, result.refreshToken, result.refreshExpiresAt, result.csrfToken);
    res.status(200).json({
      success: true,
      data: {
        accessToken: result.accessToken,
        csrfToken: result.csrfToken,
        user: result.user,
      },
    });
  } catch (error) {
    clearAuthCookies(res);
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    await authService.logoutSession(rawRefreshToken);
    clearAuthCookies(res);
    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    next(error);
  }
}

export async function logoutAll(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await authService.logoutAllSessions(req.user!.id);
    clearAuthCookies(res);
    res.status(200).json({
      success: true,
      message: 'All sessions have been logged out',
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await authService.verifyEmailToken(req.body.token);
    res.status(200).json({
      success: true,
      data: { user },
      message: 'Email verified successfully',
    });
  } catch (error) {
    next(error);
  }
}

export async function resendVerification(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await authService.resendVerificationEmail(req.user!.id);
    res.status(200).json({
      success: true,
      message: 'Verification email dispatched',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await authService.requestPasswordReset(req.body.email);
    res.status(200).json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await authService.resetPasswordWithToken(req.body.token, req.body.password);
    clearAuthCookies(res);
    res.status(200).json({
      success: true,
      message: 'Password reset successful. Please log in with your new password.',
    });
  } catch (error) {
    next(error);
  }
}
