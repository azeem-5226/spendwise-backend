import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { allowedOrigins } from '../config/cors';
import { AppError } from '../utils/appError';

export const REFRESH_COOKIE_NAME = 'sw_refresh';
export const CSRF_COOKIE_NAME = 'sw_csrf';

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.has(origin)) {
    next(new AppError('Forbidden origin', 403, 'CSRF_ORIGIN_FORBIDDEN'));
    return;
  }

  const refreshCookie = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!refreshCookie) {
    next();
    return;
  }

  const csrfCookie = req.cookies?.[CSRF_COOKIE_NAME];
  const csrfHeader = req.headers['x-csrf-token'];

  if (
    typeof csrfCookie !== 'string' ||
    typeof csrfHeader !== 'string' ||
    !csrfCookie ||
    !csrfHeader
  ) {
    next(new AppError('Missing CSRF token', 403, 'CSRF_TOKEN_MISSING'));
    return;
  }

  const a = Buffer.from(csrfCookie);
  const b = Buffer.from(csrfHeader);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    next(new AppError('Invalid CSRF token', 403, 'CSRF_TOKEN_INVALID'));
    return;
  }

  next();
}
