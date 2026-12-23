import { Document, Types } from 'mongoose';
import { Budget, IBudget } from '../models/Budget';
import { Transaction } from '../models/Transaction';
import { AppError } from '../utils/appError';
import { getMonthRange } from '../utils/dates';
import { calculateUtilizationPercent, formatCurrencyFromPaise, paiseToRupees } from '../utils/money';
import { UserSettings } from '../models/UserSettings';
import { createNotification } from './notification.service';

export interface CategoryLimitInput {
  category: string;
  limitPaise: number;
}

export interface BudgetWithProgress {
  id: string;
  month: number;
  year: number;
  totalLimitPaise: number;
  totalLimit: number;
  spentPaise: number;
  spent: number;
  remainingPaise: number;
  remaining: number;
  utilizationPercent: number;
  triggeredAlerts: number[];
  categoryBreakdown: Array<{
    category: string;
    limitPaise: number;
    limit: number;
    spentPaise: number;
    spent: number;
    remainingPaise: number;
    remaining: number;
    utilizationPercent: number;
  }>;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export async function getMonthlyExpenseBreakdown(
  userId: string,
  year: number,
  month: number
): Promise<{ totalSpentPaise: number; byCategory: Map<string, number> }> {
  const uid = new Types.ObjectId(userId);
  const { start, end } = getMonthRange(year, month);

  const rows = await Transaction.aggregate<{ _id: string; totalPaise: number }>([
    {
      $match: {
        userId: uid,
        type: 'expense',
        isDeleted: false,
        status: 'active',
        date: { $gte: start, $lt: end },
      },
    },
    {
      $group: {
        _id: '$category',
        totalPaise: {
          $sum: {
            $cond: ['$isRefund', { $multiply: ['$amountPaise', -1] }, '$amountPaise'],
          },
        },
      },
    },
  ]);

  let totalSpentPaise = 0;
  const byCategory = new Map<string, number>();
  for (const row of rows) {
    const net = Math.max(0, Math.trunc(row.totalPaise));
    byCategory.set(row._id, net);
    totalSpentPaise += net;
  }

  return { totalSpentPaise, byCategory };
}

function hydrateBudgetProgress(
  budget: IBudget | (Omit<IBudget, keyof Document> & { _id: Types.ObjectId }),
  spentPaise: number,
  byCategory: Map<string, number>
): BudgetWithProgress {
  const remainingPaise = budget.totalLimitPaise - spentPaise;
  const utilizationPercent = calculateUtilizationPercent(spentPaise, budget.totalLimitPaise);

  const categoryBreakdown = (budget.categoryLimits ?? []).map((cl) => {
    const catSpent = byCategory.get(cl.category) ?? 0;
    return {
      category: cl.category,
      limitPaise: cl.limitPaise,
      limit: paiseToRupees(cl.limitPaise),
      spentPaise: catSpent,
      spent: paiseToRupees(catSpent),
      remainingPaise: cl.limitPaise - catSpent,
      remaining: paiseToRupees(cl.limitPaise - catSpent),
      utilizationPercent: calculateUtilizationPercent(catSpent, cl.limitPaise),
    };
  });

  return {
    id: budget._id.toString(),
    month: budget.month,
    year: budget.year,
    totalLimitPaise: budget.totalLimitPaise,
    totalLimit: paiseToRupees(budget.totalLimitPaise),
    spentPaise,
    spent: paiseToRupees(spentPaise),
    remainingPaise,
    remaining: paiseToRupees(remainingPaise),
    utilizationPercent,
    triggeredAlerts: budget.triggeredAlerts ?? [],
    categoryBreakdown,
    notes: budget.notes ?? '',
    createdAt: budget.createdAt,
    updatedAt: budget.updatedAt,
  };
}

export async function evaluateBudgetAlertsForMonth(
  userId: string,
  year: number,
  month: number
): Promise<void> {
  const uid = new Types.ObjectId(userId);
  const budget = await Budget.findOne({ userId: uid, year, month });
  if (!budget || budget.totalLimitPaise <= 0) return;

  const { totalSpentPaise } = await getMonthlyExpenseBreakdown(userId, year, month);
  const pct = calculateUtilizationPercent(totalSpentPaise, budget.totalLimitPaise);

  const settings = await UserSettings.findOne({ userId: uid }).lean();
  const currency = settings?.currency ?? 'INR';

  const thresholds = [75, 90, 100];
  let updated = false;

  for (const threshold of thresholds) {
    if (pct >= threshold && !budget.triggeredAlerts.includes(threshold)) {
      budget.triggeredAlerts.push(threshold);
      updated = true;

      const spentStr = formatCurrencyFromPaise(totalSpentPaise, currency);
      const limitStr = formatCurrencyFromPaise(budget.totalLimitPaise, currency);
      const monthLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });

      await createNotification({
        userId,
        type: 'budget_alert',
        title:
          threshold === 100
            ? `Budget reached 100% for ${monthLabel}`
            : `Budget reached ${threshold}% for ${monthLabel}`,
        message: `You have spent ${spentStr} of your ${limitStr} budget (${pct.toFixed(1)}%).`,
        metadata: { year, month, threshold, spentPaise: totalSpentPaise, totalLimitPaise: budget.totalLimitPaise },
        dedupeKey: `budget:${year}:${month}:${threshold}`,
      });
    }
  }

  if (updated) {
    await budget.save();
  }
}

export async function listBudgets(
  userId: string,
  filters: { year?: number; month?: number } = {}
): Promise<BudgetWithProgress[]> {
  const query: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
  if (filters.year) query.year = filters.year;
  if (filters.month) query.month = filters.month;

  const budgets = await Budget.find(query).sort({ year: -1, month: -1 }).lean();
  return Promise.all(
    budgets.map(async (b) => {
      const { totalSpentPaise, byCategory } = await getMonthlyExpenseBreakdown(
        userId,
        b.year,
        b.month
      );
      return hydrateBudgetProgress(b, totalSpentPaise, byCategory);
    })
  );
}

export async function getBudgetById(userId: string, budgetId: string): Promise<BudgetWithProgress> {
  const budget = await Budget.findOne({
    _id: budgetId,
    userId: new Types.ObjectId(userId),
  }).lean();

  if (!budget) {
    throw new AppError('Budget not found', 404, 'BUDGET_NOT_FOUND');
  }

  const { totalSpentPaise, byCategory } = await getMonthlyExpenseBreakdown(
    userId,
    budget.year,
    budget.month
  );
  return hydrateBudgetProgress(budget, totalSpentPaise, byCategory);
}

export async function createBudget(
  userId: string,
  input: {
    month: number;
    year: number;
    totalLimitPaise: number;
    categoryLimits?: CategoryLimitInput[];
    notes?: string;
  }
): Promise<BudgetWithProgress> {
  const uid = new Types.ObjectId(userId);
  const existing = await Budget.findOne({ userId: uid, month: input.month, year: input.year });
  if (existing) {
    throw new AppError(
      'A budget already exists for this month and year. Please edit the existing budget.',
      409,
      'BUDGET_EXISTS'
    );
  }

  const budget = await Budget.create({
    userId: uid,
    month: input.month,
    year: input.year,
    totalLimitPaise: input.totalLimitPaise,
    categoryLimits: input.categoryLimits ?? [],
    notes: input.notes ?? '',
  });

  await evaluateBudgetAlertsForMonth(userId, input.year, input.month);
  const refreshed = await Budget.findById(budget._id).lean();
  const { totalSpentPaise, byCategory } = await getMonthlyExpenseBreakdown(
    userId,
    input.year,
    input.month
  );
  return hydrateBudgetProgress(refreshed!, totalSpentPaise, byCategory);
}

export async function updateBudget(
  userId: string,
  budgetId: string,
  input: {
    totalLimitPaise?: number;
    categoryLimits?: CategoryLimitInput[];
    notes?: string;
  }
): Promise<BudgetWithProgress> {
  const budget = await Budget.findOne({
    _id: budgetId,
    userId: new Types.ObjectId(userId),
  });

  if (!budget) {
    throw new AppError('Budget not found', 404, 'BUDGET_NOT_FOUND');
  }

  if (input.totalLimitPaise !== undefined) {
    budget.totalLimitPaise = input.totalLimitPaise;
    budget.triggeredAlerts = [];
  }
  if (input.categoryLimits !== undefined) {
    budget.categoryLimits = input.categoryLimits;
  }
  if (input.notes !== undefined) {
    budget.notes = input.notes;
  }

  await budget.save();
  await evaluateBudgetAlertsForMonth(userId, budget.year, budget.month);

  const refreshed = await Budget.findById(budget._id).lean();
  const { totalSpentPaise, byCategory } = await getMonthlyExpenseBreakdown(
    userId,
    budget.year,
    budget.month
  );
  return hydrateBudgetProgress(refreshed!, totalSpentPaise, byCategory);
}

export async function deleteBudget(userId: string, budgetId: string): Promise<void> {
  const deleted = await Budget.findOneAndDelete({
    _id: budgetId,
    userId: new Types.ObjectId(userId),
  });
  if (!deleted) {
    throw new AppError('Budget not found', 404, 'BUDGET_NOT_FOUND');
  }
}
