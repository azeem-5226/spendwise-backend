import { Types } from 'mongoose';
import { Notification, NotificationType } from '../models/Notification';
import { UserSettings } from '../models/UserSettings';
import { AppError } from '../utils/appError';

export async function createNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  dedupeKey?: string;
}): Promise<void> {
  const uid = new Types.ObjectId(input.userId);

  if (input.type === 'budget_alert' || input.type === 'recurring_reminder') {
    const settings = await UserSettings.findOne({ userId: uid }).lean();
    if (settings) {
      if (input.type === 'budget_alert' && !settings.budgetAlerts) return;
      if (input.type === 'recurring_reminder' && !settings.recurringReminders) return;
    }
  }

  try {
    await Notification.create({
      userId: uid,
      type: input.type,
      title: input.title,
      message: input.message,
      metadata: input.metadata ?? {},
      dedupeKey: input.dedupeKey ?? null,
    });
  } catch (err: unknown) {
    // Ignore duplicate dedupeKey conflicts (11000) so notifications stay idempotent
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return;
    }
    throw err;
  }
}

export async function listNotifications(
  userId: string,
  options: { unreadOnly?: boolean; page?: number; limit?: number } = {}
) {
  const uid = new Types.ObjectId(userId);
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 30));
  const filter: Record<string, unknown> = { userId: uid };
  if (options.unreadOnly) filter.isRead = false;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId: uid, isRead: false }),
  ]);

  return {
    items: items.map((n) => ({
      id: n._id.toString(),
      type: n.type,
      title: n.title,
      message: n.message,
      isRead: n.isRead,
      readAt: n.readAt,
      metadata: n.metadata,
      createdAt: n.createdAt,
    })),
    unreadCount,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

export async function markNotificationAsRead(userId: string, notificationId: string) {
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, userId: new Types.ObjectId(userId) },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  ).lean();

  if (!updated) {
    throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  }

  return {
    id: updated._id.toString(),
    type: updated.type,
    title: updated.title,
    message: updated.message,
    isRead: updated.isRead,
    readAt: updated.readAt,
    metadata: updated.metadata,
    createdAt: updated.createdAt,
  };
}

export async function markAllNotificationsAsRead(userId: string): Promise<number> {
  const res = await Notification.updateMany(
    { userId: new Types.ObjectId(userId), isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return res.modifiedCount;
}

export async function deleteNotification(userId: string, notificationId: string): Promise<void> {
  const deleted = await Notification.findOneAndDelete({
    _id: notificationId,
    userId: new Types.ObjectId(userId),
  });
  if (!deleted) {
    throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  }
}
