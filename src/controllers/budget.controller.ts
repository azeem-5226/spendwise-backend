import { NextFunction, Request, Response } from 'express';
import * as budgetService from '../services/budget.service';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const year = req.query.year ? Number(req.query.year) : undefined;
    const month = req.query.month ? Number(req.query.month) : undefined;
    const budgets = await budgetService.listBudgets(req.user!.id, { year, month });
    res.status(200).json({ success: true, data: { budgets } });
  } catch (error) {
    next(error);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const budget = await budgetService.getBudgetById(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, data: { budget } });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const budget = await budgetService.createBudget(req.user!.id, {
      month: req.body.month,
      year: req.body.year,
      totalLimitPaise: req.body.totalLimit,
      categoryLimits: (req.body.categoryLimits ?? []).map(
        (cl: { category: string; limit: number }) => ({
          category: cl.category,
          limitPaise: cl.limit,
        })
      ),
      notes: req.body.notes,
    });
    res.status(201).json({ success: true, data: { budget } });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const budget = await budgetService.updateBudget(req.user!.id, String(req.params.id), {
      ...(req.body.totalLimit !== undefined ? { totalLimitPaise: req.body.totalLimit } : {}),
      ...(req.body.categoryLimits !== undefined
        ? {
            categoryLimits: req.body.categoryLimits.map(
              (cl: { category: string; limit: number }) => ({
                category: cl.category,
                limitPaise: cl.limit,
              })
            ),
          }
        : {}),
      ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
    });
    res.status(200).json({ success: true, data: { budget } });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await budgetService.deleteBudget(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, message: 'Budget deleted' });
  } catch (error) {
    next(error);
  }
}
