import fs from 'fs';
import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { Budget } from '../models/Budget';
import { Category } from '../models/Category';
import { Notification } from '../models/Notification';
import { RecurringTransaction } from '../models/RecurringTransaction';
import { RefreshToken } from '../models/RefreshToken';
import { SavingsGoal } from '../models/SavingsGoal';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';
import { IUserSettings, UserSettings } from '../models/UserSettings';
import { AppError } from '../utils/appError';
import { PublicUserDto, toPublicUser } from './auth.service';

export async function getUserProfile(
  userId: string
): Promise<{ user: PublicUserDto; settings: IUserSettings }> {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  let settings = await UserSettings.findOne({ userId: user._id });
  if (!settings) {
    settings = await UserSettings.create({ userId: user._id });
  }

  return { user: toPublicUser(user), settings: settings.toObject() };
}

export async function updateUserProfile(
  userId: string,
  input: { fullName: string }
): Promise<PublicUserDto> {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { fullName: input.fullName.trim() } },
    { new: true, runValidators: true }
  );
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }
  return toPublicUser(user);
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tokenVersion += 1;
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

export async function getUserSettings(userId: string): Promise<IUserSettings> {
  let settings = await UserSettings.findOne({ userId: new Types.ObjectId(userId) });
  if (!settings) {
    settings = await UserSettings.create({ userId: new Types.ObjectId(userId) });
  }
  return settings.toObject();
}

export async function updateUserSettings(
  userId: string,
  patch: Partial<
    Pick<
      IUserSettings,
      | 'currency'
      | 'theme'
      | 'timezone'
      | 'emailNotifications'
      | 'budgetAlerts'
      | 'recurringReminders'
      | 'monthlySummaryEmail'
    >
  >
): Promise<IUserSettings> {
  const settings = await UserSettings.findOneAndUpdate(
    { userId: new Types.ObjectId(userId) },
    { $set: patch },
    { new: true, upsert: true, runValidators: true }
  );
  return settings.toObject();
}

export async function listActiveSessions(userId: string) {
  const sessions = await RefreshToken.find({
    userId: new Types.ObjectId(userId),
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .select('_id userAgent ipAddress rememberMe createdAt expiresAt')
    .sort({ createdAt: -1 })
    .lean();

  return sessions.map((s) => ({
    id: s._id.toString(),
    userAgent: s.userAgent,
    ipAddress: s.ipAddress,
    rememberMe: s.rememberMe,
    createdAt: s.createdAt,
    expiresAt: s.expiresAt,
  }));
}

export async function revokeUserSession(userId: string, sessionId: string): Promise<void> {
  const result = await RefreshToken.updateOne(
    {
      _id: sessionId,
      userId: new Types.ObjectId(userId),
      revokedAt: null,
    },
    { $set: { revokedAt: new Date() } }
  );
  if (result.matchedCount === 0) {
    throw new AppError('Session not found', 404, 'SESSION_NOT_FOUND');
  }
}

export async function deleteUserAccount(userId: string, password: string): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError('Password is incorrect', 401, 'INVALID_PASSWORD');
  }

  const uid = new Types.ObjectId(userId);
  const transactionsWithReceipts = await Transaction.find({
    userId: uid,
    receipt: { $ne: null },
  })
    .select('receipt')
    .lean();

  for (const tx of transactionsWithReceipts) {
    if (tx.receipt?.storagePath && fs.existsSync(tx.receipt.storagePath)) {
      fs.unlinkSync(tx.receipt.storagePath);
    }
  }

  await Promise.all([
    Transaction.deleteMany({ userId: uid }),
    Budget.deleteMany({ userId: uid }),
    Category.deleteMany({ userId: uid }),
    SavingsGoal.deleteMany({ userId: uid }),
    RecurringTransaction.deleteMany({ userId: uid }),
    Notification.deleteMany({ userId: uid }),
    UserSettings.deleteMany({ userId: uid }),
    RefreshToken.deleteMany({ userId: uid }),
    User.deleteOne({ _id: uid }),
  ]);
}
