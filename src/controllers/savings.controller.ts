import { NextFunction, Request, Response } from 'express';
import * as savingsService from '../services/savings.service';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const goals = await savingsService.listSavingsGoals(req.user!.id);
    res.status(200).json({ success: true, data: { goals } });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const goal = await savingsService.createSavingsGoal(req.user!.id, {
      name: req.body.name,
      targetAmountPaise: req.body.targetAmount,
      currentAmountPaise: req.body.currentAmount,
      targetDate: req.body.targetDate,
      description: req.body.description,
    });
    res.status(201).json({ success: true, data: { goal } });
  } catch (error) {
    next(error);
  }
}

export async function contribute(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const goal = await savingsService.addSavingsContribution(req.user!.id, String(req.params.id), {
      amountPaise: req.body.amount,
      note: req.body.note,
      date: req.body.date,
    });
    res.status(200).json({ success: true, data: { goal } });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const goal = await savingsService.updateSavingsGoal(req.user!.id, String(req.params.id), {
      ...(req.body.name !== undefined ? { name: req.body.name } : {}),
      ...(req.body.targetAmount !== undefined ? { targetAmountPaise: req.body.targetAmount } : {}),
      ...(req.body.targetDate !== undefined ? { targetDate: req.body.targetDate } : {}),
      ...(req.body.description !== undefined ? { description: req.body.description } : {}),
    });
    res.status(200).json({ success: true, data: { goal } });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await savingsService.deleteSavingsGoal(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, message: 'Savings goal deleted' });
  } catch (error) {
    next(error);
  }
}
