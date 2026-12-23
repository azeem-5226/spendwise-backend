import { NextFunction, Request, Response } from 'express';
import * as recurringService from '../services/recurring.service';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const items = await recurringService.listRecurringTransactions(req.user!.id);
    res.status(200).json({ success: true, data: { items } });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const item = await recurringService.createRecurringTransaction(req.user!.id, {
      title: req.body.title,
      type: req.body.type,
      amountPaise: req.body.amount,
      category: req.body.category,
      paymentMethod: req.body.paymentMethod,
      frequency: req.body.frequency,
      startDate: req.body.startDate,
      endDate: req.body.endDate,
      notes: req.body.notes,
    });
    res.status(201).json({ success: true, data: { item } });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const item = await recurringService.updateRecurringTransaction(req.user!.id, String(req.params.id), {
      ...(req.body.title !== undefined ? { title: req.body.title } : {}),
      ...(req.body.type !== undefined ? { type: req.body.type } : {}),
      ...(req.body.amount !== undefined ? { amountPaise: req.body.amount } : {}),
      ...(req.body.category !== undefined ? { category: req.body.category } : {}),
      ...(req.body.paymentMethod !== undefined ? { paymentMethod: req.body.paymentMethod } : {}),
      ...(req.body.frequency !== undefined ? { frequency: req.body.frequency } : {}),
      ...(req.body.endDate !== undefined ? { endDate: req.body.endDate } : {}),
      ...(req.body.status !== undefined ? { status: req.body.status } : {}),
      ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
    });
    res.status(200).json({ success: true, data: { item } });
  } catch (error) {
    next(error);
  }
}

export async function togglePause(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const item = await recurringService.togglePauseRecurring(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, data: { item } });
  } catch (error) {
    next(error);
  }
}

export async function processDue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const asOfDate = req.body?.asOfDate ? new Date(req.body.asOfDate) : new Date();
    const result = await recurringService.processDueRecurringTransactions(asOfDate, req.user!.id);
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await recurringService.deleteRecurringTransaction(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, message: 'Recurring payment deleted' });
  } catch (error) {
    next(error);
  }
}
