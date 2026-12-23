import { NextFunction, Request, Response } from 'express';
import * as analyticsService from '../services/analytics.service';

function parseMonthYear(req: Request): { year: number; month: number } {
  const now = new Date();
  const year = req.query.year ? Number(req.query.year) : now.getUTCFullYear();
  const month = req.query.month ? Number(req.query.month) : now.getUTCMonth() + 1;
  return {
    year: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : now.getUTCFullYear(),
    month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : now.getUTCMonth() + 1,
  };
}

export async function dashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { year, month } = parseMonthYear(req);
    const data = await analyticsService.getDashboardAnalytics(req.user!.id, year, month);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function monthly(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { year, month } = parseMonthYear(req);
    const data = await analyticsService.getMonthlyAnalytics(req.user!.id, year, month);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function yearly(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const now = new Date();
    const rawYear = req.query.year ? Number(req.query.year) : now.getUTCFullYear();
    const year =
      Number.isInteger(rawYear) && rawYear >= 2000 && rawYear <= 2100
        ? rawYear
        : now.getUTCFullYear();
    const data = await analyticsService.getYearlyAnalytics(req.user!.id, year);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function categories(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { year, month } = parseMonthYear(req);
    const type = req.query.type === 'income' ? 'income' : 'expense';
    const data = await analyticsService.getCategoryAnalytics(req.user!.id, year, month, type);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function comparison(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { year, month } = parseMonthYear(req);
    const data = await analyticsService.getComparisonAnalytics(req.user!.id, year, month);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
