import { Types } from 'mongoose';
import { Budget } from '../models/Budget';
import { SavingsGoal } from '../models/SavingsGoal';
import { Transaction } from '../models/Transaction';
import { getDaysInMonth, getMonthRange, getPreviousMonth, getYearRange } from '../utils/dates';
import { calculateUtilizationPercent, paiseToRupees } from '../utils/money';
import { toTransactionDto } from './transaction.service';

const NET_AMOUNT_EXPR = {
  $cond: ['$isRefund', { $multiply: ['$amountPaise', -1] }, '$amountPaise'],
};

async function getMonthTotals(userId: Types.ObjectId, year: number, month: number) {
  const { start, end } = getMonthRange(year, month);
  const rows = await Transaction.aggregate<{ _id: 'expense' | 'income'; totalPaise: number }>([
    {
      $match: {
        userId,
        isDeleted: false,
        status: 'active',
        date: { $gte: start, $lt: end },
      },
    },
    {
      $group: {
        _id: '$type',
        totalPaise: { $sum: NET_AMOUNT_EXPR },
      },
    },
  ]);

  let expensePaise = 0;
  let incomePaise = 0;
  for (const r of rows) {
    if (r._id === 'expense') expensePaise = Math.max(0, Math.trunc(r.totalPaise));
    if (r._id === 'income') incomePaise = Math.max(0, Math.trunc(r.totalPaise));
  }
  return { expensePaise, incomePaise };
}

export async function getDashboardAnalytics(userId: string, year: number, month: number) {
  const uid = new Types.ObjectId(userId);
  const { start, end } = getMonthRange(year, month);

  const [totals, budget, savingsGoals, recentTxs, categoryRows, dailyRows] = await Promise.all([
    getMonthTotals(uid, year, month),
    Budget.findOne({ userId: uid, year, month }).lean(),
    SavingsGoal.find({ userId: uid }).select('currentAmountPaise').lean(),
    Transaction.find({ userId: uid, isDeleted: false, status: 'active', date: { $gte: start, $lt: end } })
      .sort({ date: -1, createdAt: -1 })
      .limit(8)
      .lean(),
    Transaction.aggregate<{ _id: string; totalPaise: number; count: number }>([
      {
        $match: {
          userId: uid,
          type: 'expense',
          isDeleted: false,
          status: 'active',
          date: { $gte: start, $lt: end },
        },
      },
      { $group: { _id: '$category', totalPaise: { $sum: NET_AMOUNT_EXPR }, count: { $sum: 1 } } },
      { $sort: { totalPaise: -1 } },
    ]),
    Transaction.aggregate<{ _id: number; totalPaise: number }>([
      {
        $match: {
          userId: uid,
          type: 'expense',
          isDeleted: false,
          status: 'active',
          date: { $gte: start, $lt: end },
        },
      },
      { $group: { _id: { $dayOfMonth: '$date' }, totalPaise: { $sum: NET_AMOUNT_EXPR } } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const monthlyBudgetPaise = budget?.totalLimitPaise ?? 0;
  const remainingBudgetPaise = monthlyBudgetPaise - totals.expensePaise;
  const netCashFlowPaise = totals.incomePaise - totals.expensePaise;
  const remainingBalancePaise = budget ? remainingBudgetPaise : netCashFlowPaise;
  const totalSavingsPaise = savingsGoals.reduce((acc, g) => acc + g.currentAmountPaise, 0);
  const budgetUsedPercent = calculateUtilizationPercent(totals.expensePaise, monthlyBudgetPaise);

  // Last 6 months Income vs Expense series
  const sixMonthsStart = new Date(Date.UTC(year, month - 6, 1, 0, 0, 0, 0));
  const monthlySeriesRows = await Transaction.aggregate<{
    _id: { year: number; month: number; type: 'expense' | 'income' };
    totalPaise: number;
  }>([
    {
      $match: {
        userId: uid,
        isDeleted: false,
        status: 'active',
        date: { $gte: sixMonthsStart, $lt: end },
      },
    },
    {
      $group: {
        _id: {
          year: { $year: '$date' },
          month: { $month: '$date' },
          type: '$type',
        },
        totalPaise: { $sum: NET_AMOUNT_EXPR },
      },
    },
  ]);

  const monthlySeriesMap = new Map<string, { incomePaise: number; expensePaise: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;
    monthlySeriesMap.set(key, { incomePaise: 0, expensePaise: 0 });
  }
  for (const row of monthlySeriesRows) {
    const key = `${row._id.year}-${row._id.month}`;
    const entry = monthlySeriesMap.get(key);
    if (!entry) continue;
    const val = Math.max(0, Math.trunc(row.totalPaise));
    if (row._id.type === 'income') entry.incomePaise = val;
    if (row._id.type === 'expense') entry.expensePaise = val;
  }

  const incomeVsExpense = Array.from(monthlySeriesMap.entries()).map(([key, vals]) => {
    const [y, m] = key.split('-').map(Number);
    const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    });
    return {
      label,
      year: y,
      month: m,
      incomePaise: vals.incomePaise,
      income: paiseToRupees(vals.incomePaise),
      expensePaise: vals.expensePaise,
      expense: paiseToRupees(vals.expensePaise),
    };
  });

  const daysInMonth = getDaysInMonth(year, month);
  const dailyMap = new Map<number, number>(
    dailyRows.map((d) => [d._id, Math.max(0, Math.trunc(d.totalPaise))])
  );
  const dailySpending = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const p = dailyMap.get(day) ?? 0;
    return {
      day,
      label: String(day).padStart(2, '0'),
      amountPaise: p,
      amount: paiseToRupees(p),
    };
  });

  const catSpendMap = new Map<string, number>();
  const categoryBreakdown = categoryRows
    .filter((c) => c.totalPaise > 0)
    .map((c) => {
      const p = Math.trunc(c.totalPaise);
      catSpendMap.set(c._id, p);
      return {
        category: c._id,
        amountPaise: p,
        amount: paiseToRupees(p),
        count: c.count,
        percent: calculateUtilizationPercent(p, totals.expensePaise),
      };
    });

  return {
    period: { year, month },
    summary: {
      monthlyIncomePaise: totals.incomePaise,
      monthlyIncome: paiseToRupees(totals.incomePaise),
      monthlyBudgetPaise,
      monthlyBudget: paiseToRupees(monthlyBudgetPaise),
      totalExpensesPaise: totals.expensePaise,
      totalExpenses: paiseToRupees(totals.expensePaise),
      remainingBudgetPaise,
      remainingBudget: paiseToRupees(remainingBudgetPaise),
      netCashFlowPaise,
      netCashFlow: paiseToRupees(netCashFlowPaise),
      remainingBalancePaise,
      remainingBalance: paiseToRupees(remainingBalancePaise),
      totalSavingsPaise,
      totalSavings: paiseToRupees(totalSavingsPaise),
      budgetUsedPercent,
      hasBudget: Boolean(budget),
    },
    recentTransactions: recentTxs.map((t) => toTransactionDto(t)),
    categoryBreakdown,
    dailySpending,
    incomeVsExpense,
    budgetProgress: budget
      ? {
          id: budget._id.toString(),
          totalLimitPaise: budget.totalLimitPaise,
          totalLimit: paiseToRupees(budget.totalLimitPaise),
          spentPaise: totals.expensePaise,
          spent: paiseToRupees(totals.expensePaise),
          remainingPaise: remainingBudgetPaise,
          remaining: paiseToRupees(remainingBudgetPaise),
          utilizationPercent: budgetUsedPercent,
          categoryLimits: (budget.categoryLimits ?? []).map((cl) => {
            const spent = catSpendMap.get(cl.category) ?? 0;
            return {
              category: cl.category,
              limitPaise: cl.limitPaise,
              limit: paiseToRupees(cl.limitPaise),
              spentPaise: spent,
              spent: paiseToRupees(spent),
              utilizationPercent: calculateUtilizationPercent(spent, cl.limitPaise),
            };
          }),
        }
      : null,
  };
}

export async function getMonthlyAnalytics(userId: string, year: number, month: number) {
  const dashboard = await getDashboardAnalytics(userId, year, month);
  const uid = new Types.ObjectId(userId);
  const prev = getPreviousMonth(year, month);
  const prevTotals = await getMonthTotals(uid, prev.year, prev.month);

  const daysInMonth = getDaysInMonth(year, month);
  const now = new Date();
  const isCurrentMonth = now.getUTCFullYear() === year && now.getUTCMonth() + 1 === month;
  const elapsedDays = isCurrentMonth ? Math.max(1, now.getUTCDate()) : daysInMonth;

  const totalExpensePaise = dashboard.summary.totalExpensesPaise;
  const averageDailySpendingPaise = Math.round(totalExpensePaise / elapsedDays);

  let mostExpensiveDay: { day: number; amountPaise: number; amount: number } | null = null;
  for (const d of dashboard.dailySpending) {
    if (d.amountPaise > 0 && (!mostExpensiveDay || d.amountPaise > mostExpensiveDay.amountPaise)) {
      mostExpensiveDay = { day: d.day, amountPaise: d.amountPaise, amount: d.amount };
    }
  }

  // Weekly breakdown (Weeks 1..5 of the month)
  const weeklyMap = [0, 0, 0, 0, 0];
  for (const d of dashboard.dailySpending) {
    const weekIdx = Math.min(4, Math.floor((d.day - 1) / 7));
    weeklyMap[weekIdx] += d.amountPaise;
  }
  const weeklyExpenses = weeklyMap.map((p, idx) => ({
    week: `Week ${idx + 1}`,
    amountPaise: p,
    amount: paiseToRupees(p),
  }));

  const expenseDiffPaise = totalExpensePaise - prevTotals.expensePaise;
  const expenseChangePercent =
    prevTotals.expensePaise > 0
      ? Number(((expenseDiffPaise / prevTotals.expensePaise) * 100).toFixed(2))
      : totalExpensePaise > 0
        ? 100
        : 0;

  const projectedMonthExpensesPaise = isCurrentMonth
    ? Math.round((totalExpensePaise / elapsedDays) * daysInMonth)
    : totalExpensePaise;
  const expectedMonthEndBalancePaise =
    dashboard.summary.monthlyIncomePaise - projectedMonthExpensesPaise;

  // Savings growth over the last 6 months (cumulative net cash flow across those months)
  let runningSavings = 0;
  const savingsGrowth = dashboard.incomeVsExpense.map((item) => {
    const net = item.incomePaise - item.expensePaise;
    runningSavings += net;
    return {
      label: item.label,
      monthlyNetPaise: net,
      monthlyNet: paiseToRupees(net),
      cumulativePaise: runningSavings,
      cumulative: paiseToRupees(runningSavings),
    };
  });

  const highestCategory = dashboard.categoryBreakdown[0] ?? null;

  return {
    ...dashboard,
    weeklyExpenses,
    savingsGrowth,
    insights: {
      highestSpendingCategory: highestCategory
        ? {
            category: highestCategory.category,
            amountPaise: highestCategory.amountPaise,
            amount: highestCategory.amount,
            percent: highestCategory.percent,
          }
        : null,
      averageDailySpendingPaise,
      averageDailySpending: paiseToRupees(averageDailySpendingPaise),
      totalMonthlySavingsPaise: dashboard.summary.netCashFlowPaise,
      totalMonthlySavings: dashboard.summary.netCashFlow,
      previousMonthExpensePaise: prevTotals.expensePaise,
      previousMonthExpense: paiseToRupees(prevTotals.expensePaise),
      previousMonthIncomePaise: prevTotals.incomePaise,
      previousMonthIncome: paiseToRupees(prevTotals.incomePaise),
      expenseDifferencePaise: expenseDiffPaise,
      expenseDifference: paiseToRupees(expenseDiffPaise),
      expenseChangePercent,
      expectedMonthEndBalancePaise,
      expectedMonthEndBalance: paiseToRupees(expectedMonthEndBalancePaise),
      mostExpensiveDay,
      budgetUtilizationPercent: dashboard.summary.budgetUsedPercent,
    },
  };
}

export async function getYearlyAnalytics(userId: string, year: number) {
  const uid = new Types.ObjectId(userId);
  const { start, end } = getYearRange(year);

  const [monthlyRows, categoryRows, budgets] = await Promise.all([
    Transaction.aggregate<{
      _id: { month: number; type: 'expense' | 'income' };
      totalPaise: number;
    }>([
      {
        $match: {
          userId: uid,
          isDeleted: false,
          status: 'active',
          date: { $gte: start, $lt: end },
        },
      },
      {
        $group: {
          _id: { month: { $month: '$date' }, type: '$type' },
          totalPaise: { $sum: NET_AMOUNT_EXPR },
        },
      },
    ]),
    Transaction.aggregate<{ _id: string; totalPaise: number }>([
      {
        $match: {
          userId: uid,
          type: 'expense',
          isDeleted: false,
          status: 'active',
          date: { $gte: start, $lt: end },
        },
      },
      { $group: { _id: '$category', totalPaise: { $sum: NET_AMOUNT_EXPR } } },
      { $sort: { totalPaise: -1 } },
    ]),
    Budget.find({ userId: uid, year }).lean(),
  ]);

  const budgetByMonth = new Map<number, number>(budgets.map((b) => [b.month, b.totalLimitPaise]));
  const months = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const label = new Date(Date.UTC(year, idx, 1)).toLocaleString('en-US', {
      month: 'short',
      timeZone: 'UTC',
    });
    return {
      month: m,
      label,
      incomePaise: 0,
      income: 0,
      expensePaise: 0,
      expense: 0,
      budgetPaise: budgetByMonth.get(m) ?? 0,
      budget: paiseToRupees(budgetByMonth.get(m) ?? 0),
      netSavingsPaise: 0,
      netSavings: 0,
    };
  });

  for (const row of monthlyRows) {
    const item = months[row._id.month - 1];
    if (!item) continue;
    const val = Math.max(0, Math.trunc(row.totalPaise));
    if (row._id.type === 'income') {
      item.incomePaise = val;
      item.income = paiseToRupees(val);
    } else {
      item.expensePaise = val;
      item.expense = paiseToRupees(val);
    }
    item.netSavingsPaise = item.incomePaise - item.expensePaise;
    item.netSavings = paiseToRupees(item.netSavingsPaise);
  }

  const totalIncomePaise = months.reduce((s, m) => s + m.incomePaise, 0);
  const totalExpensePaise = months.reduce((s, m) => s + m.expensePaise, 0);

  return {
    year,
    totals: {
      totalIncomePaise,
      totalIncome: paiseToRupees(totalIncomePaise),
      totalExpensePaise,
      totalExpense: paiseToRupees(totalExpensePaise),
      netSavingsPaise: totalIncomePaise - totalExpensePaise,
      netSavings: paiseToRupees(totalIncomePaise - totalExpensePaise),
    },
    months,
    categories: categoryRows
      .filter((c) => c.totalPaise > 0)
      .map((c) => ({
        category: c._id,
        amountPaise: Math.trunc(c.totalPaise),
        amount: paiseToRupees(Math.trunc(c.totalPaise)),
        percent: calculateUtilizationPercent(Math.trunc(c.totalPaise), totalExpensePaise),
      })),
  };
}

export async function getCategoryAnalytics(
  userId: string,
  year: number,
  month: number,
  type: 'expense' | 'income' = 'expense'
) {
  const uid = new Types.ObjectId(userId);
  const { start, end } = getMonthRange(year, month);

  const rows = await Transaction.aggregate<{ _id: string; totalPaise: number; count: number }>([
    {
      $match: {
        userId: uid,
        type,
        isDeleted: false,
        status: 'active',
        date: { $gte: start, $lt: end },
      },
    },
    { $group: { _id: '$category', totalPaise: { $sum: NET_AMOUNT_EXPR }, count: { $sum: 1 } } },
    { $sort: { totalPaise: -1 } },
  ]);

  const totalPaise = rows.reduce((s, r) => s + Math.max(0, Math.trunc(r.totalPaise)), 0);
  return {
    year,
    month,
    type,
    totalPaise,
    total: paiseToRupees(totalPaise),
    categories: rows
      .filter((r) => r.totalPaise > 0)
      .map((r) => ({
        category: r._id,
        amountPaise: Math.trunc(r.totalPaise),
        amount: paiseToRupees(Math.trunc(r.totalPaise)),
        count: r.count,
        percent: calculateUtilizationPercent(Math.trunc(r.totalPaise), totalPaise),
      })),
  };
}

export async function getComparisonAnalytics(userId: string, year: number, month: number) {
  const uid = new Types.ObjectId(userId);
  const prev = getPreviousMonth(year, month);
  const [currentTotals, previousTotals] = await Promise.all([
    getMonthTotals(uid, year, month),
    getMonthTotals(uid, prev.year, prev.month),
  ]);

  const expenseDeltaPaise = currentTotals.expensePaise - previousTotals.expensePaise;
  const incomeDeltaPaise = currentTotals.incomePaise - previousTotals.incomePaise;

  return {
    current: {
      year,
      month,
      incomePaise: currentTotals.incomePaise,
      income: paiseToRupees(currentTotals.incomePaise),
      expensePaise: currentTotals.expensePaise,
      expense: paiseToRupees(currentTotals.expensePaise),
      netPaise: currentTotals.incomePaise - currentTotals.expensePaise,
      net: paiseToRupees(currentTotals.incomePaise - currentTotals.expensePaise),
    },
    previous: {
      year: prev.year,
      month: prev.month,
      incomePaise: previousTotals.incomePaise,
      income: paiseToRupees(previousTotals.incomePaise),
      expensePaise: previousTotals.expensePaise,
      expense: paiseToRupees(previousTotals.expensePaise),
      netPaise: previousTotals.incomePaise - previousTotals.expensePaise,
      net: paiseToRupees(previousTotals.incomePaise - previousTotals.expensePaise),
    },
    changes: {
      expenseDeltaPaise,
      expenseDelta: paiseToRupees(expenseDeltaPaise),
      expenseChangePercent:
        previousTotals.expensePaise > 0
          ? Number(((expenseDeltaPaise / previousTotals.expensePaise) * 100).toFixed(2))
          : currentTotals.expensePaise > 0
            ? 100
            : 0,
      incomeDeltaPaise,
      incomeDelta: paiseToRupees(incomeDeltaPaise),
      incomeChangePercent:
        previousTotals.incomePaise > 0
          ? Number(((incomeDeltaPaise / previousTotals.incomePaise) * 100).toFixed(2))
          : currentTotals.incomePaise > 0
            ? 100
            : 0,
    },
  };
}
