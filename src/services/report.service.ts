import { Types } from 'mongoose';
import { Transaction } from '../models/Transaction';
import { User } from '../models/User';
import { UserSettings } from '../models/UserSettings';
import { AppError } from '../utils/appError';
import { buildReportCsv, buildReportPdf, ReportDocumentData } from '../utils/csvPdf';
import { getMonthRange, getYearRange, toIsoDateKey } from '../utils/dates';
import { paiseToRupees } from '../utils/money';
import { toTransactionDto } from './transaction.service';

export type ReportType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'category'
  | 'income'
  | 'expense';

export interface ReportQueryInput {
  type: ReportType;
  year?: number;
  month?: number;
  date?: Date;
  category?: string;
}

function resolvePeriod(query: ReportQueryInput): { start: Date; end: Date; subtitle: string } {
  const now = new Date();
  const year = query.year ?? now.getUTCFullYear();
  const month = query.month ?? now.getUTCMonth() + 1;

  if (query.type === 'daily') {
    const target = query.date ?? now;
    const start = new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate(), 0, 0, 0, 0)
    );
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    return { start, end, subtitle: `Daily Report — ${toIsoDateKey(start)}` };
  }

  if (query.type === 'weekly') {
    const target = query.date ?? now;
    const endDay = new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate() + 1, 0, 0, 0, 0)
    );
    const start = new Date(endDay.getTime() - 7 * 24 * 60 * 60 * 1000);
    return {
      start,
      end: endDay,
      subtitle: `Weekly Report — ${toIsoDateKey(start)} to ${toIsoDateKey(new Date(endDay.getTime() - 1))}`,
    };
  }

  if (query.type === 'yearly') {
    const { start, end } = getYearRange(year);
    return { start, end, subtitle: `Yearly Report — ${year}` };
  }

  const { start, end } = getMonthRange(year, month);
  const label = start.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { start, end, subtitle: `${label}` };
}

export async function generateReportData(userId: string, query: ReportQueryInput) {
  const uid = new Types.ObjectId(userId);
  const [user, settings] = await Promise.all([
    User.findById(uid).select('fullName email').lean(),
    UserSettings.findOne({ userId: uid }).select('currency').lean(),
  ]);

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const { start, end, subtitle } = resolvePeriod(query);
  const txFilter: Record<string, unknown> = {
    userId: uid,
    isDeleted: false,
    status: 'active',
    date: { $gte: start, $lt: end },
  };

  if (query.type === 'income') {
    txFilter.type = 'income';
  } else if (query.type === 'expense') {
    txFilter.type = 'expense';
  }
  if (query.type === 'category' && query.category) {
    txFilter.category = query.category;
  }

  const txs = await Transaction.find(txFilter).sort({ date: -1, createdAt: -1 }).lean();

  let totalIncomePaise = 0;
  let totalExpensePaise = 0;
  const catTotalsMap = new Map<string, { category: string; type: string; totalPaise: number }>();

  for (const tx of txs) {
    const signed = tx.isRefund ? -tx.amountPaise : tx.amountPaise;
    if (tx.type === 'income') totalIncomePaise += signed;
    else totalExpensePaise += signed;

    const mapKey = `${tx.type}:${tx.category}`;
    const existing = catTotalsMap.get(mapKey) ?? {
      category: tx.category,
      type: tx.type,
      totalPaise: 0,
    };
    existing.totalPaise += signed;
    catTotalsMap.set(mapKey, existing);
  }

  totalIncomePaise = Math.max(0, totalIncomePaise);
  totalExpensePaise = Math.max(0, totalExpensePaise);
  const netBalancePaise = totalIncomePaise - totalExpensePaise;

  const categoryTotals = Array.from(catTotalsMap.values()).sort(
    (a, b) => b.totalPaise - a.totalPaise
  );

  const titleMap: Record<ReportType, string> = {
    daily: 'Daily Financial Report',
    weekly: 'Weekly Financial Report',
    monthly: 'Monthly Financial Report',
    yearly: 'Yearly Financial Report',
    category: query.category ? `Category Report: ${query.category}` : 'Category Financial Report',
    income: 'Income Report',
    expense: 'Expense Report',
  };

  const docData: ReportDocumentData = {
    title: titleMap[query.type],
    subtitle,
    userEmail: user.email,
    userName: user.fullName,
    currency: settings?.currency ?? 'INR',
    totalIncomePaise,
    totalExpensePaise,
    netBalancePaise,
    categoryTotals,
    transactions: txs.map((t) => ({
      date: t.date,
      description: t.description,
      category: t.category,
      type: t.type,
      paymentMethod: t.paymentMethod,
      amountPaise: t.amountPaise,
      isRefund: Boolean(t.isRefund),
    })),
  };

  return {
    meta: {
      title: docData.title,
      subtitle: docData.subtitle,
      type: query.type,
      currency: docData.currency,
      periodStart: start,
      periodEnd: end,
    },
    summary: {
      totalIncomePaise,
      totalIncome: paiseToRupees(totalIncomePaise),
      totalExpensePaise,
      totalExpense: paiseToRupees(totalExpensePaise),
      netBalancePaise,
      netBalance: paiseToRupees(netBalancePaise),
      transactionCount: txs.length,
    },
    categoryTotals: categoryTotals.map((c) => ({
      ...c,
      total: paiseToRupees(c.totalPaise),
    })),
    transactions: txs.map((t) => toTransactionDto(t)),
    docData,
  };
}

export async function exportReportFile(
  userId: string,
  query: ReportQueryInput,
  format: 'csv' | 'pdf'
): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
  const report = await generateReportData(userId, query);
  const stamp = toIsoDateKey(new Date());
  if (format === 'csv') {
    const csv = buildReportCsv(report.docData);
    return {
      buffer: Buffer.from(csv, 'utf8'),
      mimeType: 'text/csv; charset=utf-8',
      filename: `spendwise-${query.type}-report-${stamp}.csv`,
    };
  }

  const pdfBuffer = await buildReportPdf(report.docData);
  return {
    buffer: pdfBuffer,
    mimeType: 'application/pdf',
    filename: `spendwise-${query.type}-report-${stamp}.pdf`,
  };
}
