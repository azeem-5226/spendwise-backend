import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { RefreshToken } from '../models/RefreshToken';
import { IUser, User } from '../models/User';
import { UserSettings } from '../models/UserSettings';
import { AppError } from '../utils/appError';
import { sendEmail } from '../utils/email';
import {
  generateRandomToken,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/tokens';
import { seedDefaultCategoriesForUser } from './category.service';

export interface SessionContext {
  userAgent?: string;
  ipAddress?: string;
}

export interface AuthTokensResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  csrfToken: string;
  user: PublicUserDto;
  verificationTokenPreview?: string;
}

export interface PublicUserDto {
  id: string;
  fullName: string;
  email: string;
  isEmailVerified: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export function toPublicUser(user: IUser): PublicUserDto {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    isEmailVerified: user.isEmailVerified,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
  };
}

async function issueSessionTokens(
  user: IUser,
  rememberMe: boolean,
  ctx: SessionContext,
  existingFamilyId?: string
): Promise<{
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  csrfToken: string;
}> {
  const familyId = existingFamilyId ?? crypto.randomUUID();
  const days = rememberMe ? env.JWT_REFRESH_REMEMBER_DAYS : env.JWT_REFRESH_EXPIRES_DAYS;

  const accessToken = signAccessToken({
    sub: user._id.toString(),
    email: user.email,
    tokenVersion: user.tokenVersion,
  });

  const { token: refreshToken, expiresAt } = signRefreshToken(
    user._id.toString(),
    familyId,
    days
  );

  await RefreshToken.create({
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    familyId,
    expiresAt,
    rememberMe,
    userAgent: (ctx.userAgent ?? 'Unknown').slice(0, 512),
    ipAddress: (ctx.ipAddress ?? 'Unknown').slice(0, 128),
  });

  const csrfToken = generateRandomToken(24);
  return { accessToken, refreshToken, refreshExpiresAt: expiresAt, csrfToken };
}

export async function registerUser(
  input: { fullName: string; email: string; password: string },
  ctx: SessionContext
): Promise<AuthTokensResult> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const rawVerificationToken = generateRandomToken(24);

  const user = await User.create({
    fullName: input.fullName.trim(),
    email: normalizedEmail,
    passwordHash,
    isEmailVerified: false,
    emailVerificationTokenHash: hashToken(rawVerificationToken),
    emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    lastLoginAt: new Date(),
  });

  await Promise.all([
    UserSettings.create({ userId: user._id }),
    seedDefaultCategoriesForUser(user._id),
  ]);

  const verifyUrl = `${env.FRONTEND_URL}/verify-email?token=${rawVerificationToken}`;
  await sendEmail({
    to: user.email,
    subject: 'Verify your SpendWise email address',
    text: `Welcome to SpendWise, ${user.fullName}! Verify your email here: ${verifyUrl}`,
    html: `<p>Welcome to SpendWise, <strong>${user.fullName}</strong>!</p><p>Click <a href="${verifyUrl}">here</a> to verify your email address.</p>`,
  });

  const tokens = await issueSessionTokens(user, false, ctx);

  return {
    ...tokens,
    user: toPublicUser(user),
    ...(env.NODE_ENV !== 'production' ? { verificationTokenPreview: rawVerificationToken } : {}),
  };
}

export async function loginUser(
  input: { email: string; password: string; rememberMe?: boolean },
  ctx: SessionContext
): Promise<AuthTokensResult> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!isValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const tokens = await issueSessionTokens(user, Boolean(input.rememberMe), ctx);
  return {
    ...tokens,
    user: toPublicUser(user),
  };
}

export async function rotateRefreshToken(
  rawRefreshToken: string,
  ctx: SessionContext
): Promise<AuthTokensResult> {
  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401, 'REFRESH_INVALID');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const stored = await RefreshToken.findOne({ tokenHash });

  if (!stored) {
    // Unknown token with valid signature -> possible reuse of evicted token; revoke family
    await RefreshToken.updateMany(
      { familyId: decoded.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError('Refresh token is no longer valid', 401, 'REFRESH_REVOKED');
  }

  if (stored.revokedAt) {
    // Refresh token reuse detected -> revoke entire token family immediately
    await RefreshToken.updateMany(
      { familyId: stored.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError('Refresh token reuse detected. Please log in again.', 401, 'TOKEN_REUSE');
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    stored.revokedAt = new Date();
    await stored.save();
    throw new AppError('Refresh session has expired', 401, 'REFRESH_EXPIRED');
  }

  const user = await User.findById(stored.userId);
  if (!user) {
    throw new AppError('Account not found', 401, 'UNAUTHORIZED');
  }

  const nextTokens = await issueSessionTokens(user, stored.rememberMe, ctx, stored.familyId);
  stored.revokedAt = new Date();
  stored.replacedByTokenHash = hashToken(nextTokens.refreshToken);
  await stored.save();

  return {
    ...nextTokens,
    user: toPublicUser(user),
  };
}

export async function logoutSession(rawRefreshToken?: string): Promise<void> {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  await RefreshToken.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

export async function logoutAllSessions(userId: string): Promise<void> {
  await Promise.all([
    User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } }),
    RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } }),
  ]);
}

export async function verifyEmailToken(rawToken: string): Promise<PublicUserDto> {
  const tokenHash = hashToken(rawToken);
  const user = await User.findOne({
    emailVerificationTokenHash: tokenHash,
    emailVerificationExpires: { $gt: new Date() },
  }).select('+emailVerificationTokenHash +emailVerificationExpires');

  if (!user) {
    throw new AppError('Verification link is invalid or expired', 400, 'INVALID_VERIFICATION_TOKEN');
  }

  user.isEmailVerified = true;
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpires = null;
  await user.save();

  return toPublicUser(user);
}

export async function resendVerificationEmail(
  userId: string
): Promise<{ verificationTokenPreview?: string }> {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }
  if (user.isEmailVerified) {
    throw new AppError('Email address is already verified', 400, 'ALREADY_VERIFIED');
  }

  const rawToken = generateRandomToken(24);
  user.emailVerificationTokenHash = hashToken(rawToken);
  user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();

  const verifyUrl = `${env.FRONTEND_URL}/verify-email?token=${rawToken}`;
  await sendEmail({
    to: user.email,
    subject: 'Verify your SpendWise email address',
    text: `Verify your SpendWise email here: ${verifyUrl}`,
    html: `<p>Click <a href="${verifyUrl}">here</a> to verify your SpendWise email address.</p>`,
  });

  return env.NODE_ENV !== 'production' ? { verificationTokenPreview: rawToken } : {};
}

export async function requestPasswordReset(
  email: string
): Promise<{ resetTokenPreview?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    return {};
  }

  const rawToken = generateRandomToken(24);
  user.passwordResetTokenHash = hashToken(rawToken);
  user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
  await user.save();

  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;
  await sendEmail({
    to: user.email,
    subject: 'Reset your SpendWise password',
    text: `Reset your SpendWise password here (valid for 1 hour): ${resetUrl}`,
    html: `<p>You requested a password reset. Click <a href="${resetUrl}">here</a> to set a new password (valid for 1 hour).</p>`,
  });

  return env.NODE_ENV !== 'production' ? { resetTokenPreview: rawToken } : {};
}

export async function resetPasswordWithToken(rawToken: string, newPassword: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const user = await User.findOne({
    passwordResetTokenHash: tokenHash,
    passwordResetExpires: { $gt: new Date() },
  }).select('+passwordHash +passwordResetTokenHash +passwordResetExpires');

  if (!user) {
    throw new AppError('Password reset token is invalid or expired', 400, 'INVALID_RESET_TOKEN');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.passwordResetTokenHash = null;
  user.passwordResetExpires = null;
  user.tokenVersion += 1;
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}
