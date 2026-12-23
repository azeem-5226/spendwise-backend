import { NextFunction, Request, Response } from 'express';
import * as notificationService from '../services/notification.service';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const unreadOnly = req.query.unreadOnly === 'true';
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 30;
    const result = await notificationService.listNotifications(req.user!.id, {
      unreadOnly,
      page,
      limit,
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function markRead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const notification = await notificationService.markNotificationAsRead(
      req.user!.id,
      String(req.params.id)
    );
    res.status(200).json({ success: true, data: { notification } });
  } catch (error) {
    next(error);
  }
}

export async function markAllRead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const updatedCount = await notificationService.markAllNotificationsAsRead(req.user!.id);
    res.status(200).json({ success: true, data: { updatedCount } });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await notificationService.deleteNotification(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, message: 'Notification deleted' });
  } catch (error) {
    next(error);
  }
}
