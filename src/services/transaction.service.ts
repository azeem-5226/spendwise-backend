import fs from 'fs';
import { Document, Types } from 'mongoose';
import { IReceiptAttachment, ITransaction, PaymentMethod, Transaction, TransactionType } from '../models/Transaction';
import { AppError } from '../utils/appError';
import { paiseToRupees } from '../utils/money';
import { evaluateBudgetAlertsForMonth } from './budget.service';

export interface TransactionDto {
  id: string;
  type: TransactionType;
  amountPaise: number;
  amount: number;
  category: string;
  description: string;
  date: Date;
  paymentMethod: PaymentMethod;
  notes: string;
  isRefund: boolean;
  status: 'active' | 'void';
  hasReceipt: boolean;
  receipt: {
    originalName: string;
    mimeType: string;
    size: number;
  } | null;
  recurringId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toTransactionDto(tx: ITransaction | (Omit<ITransaction, keyof Document> & { _id: Types.ObjectId })): TransactionDto {
  return {
    id: tx._id.toString(),
    type: tx.type,
    amountPaise: tx.amountPaise,
    amount: paiseToRupees(tx.amountPaise),
    category: tx.category,
    description: tx.description,
    date: tx.date,
    paymentMethod: tx.paymentMethod,
    notes: tx.notes ?? '',
    isRefund: Boolean(tx.isRefund),
    status: tx.status,
    hasReceipt: Boolean(tx.receipt),
    receipt: tx.receipt
      ? {
          originalName: tx.receipt.originalName,
          mimeType: tx.receipt.mimeType,
          size: tx.receipt.size,
        }
      : null,
    recurringId: tx.recurringId ? tx.recurringId.toString() : null,
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
  };
}

export interface ListTransactionsQuery {
  type?: TransactionType;
  category?: string;
  paymentMethod?: string;
  search?: string;
  startDate?: Date;
  endDate?: Date;
  month?: number;
  year?: number;
  sortBy?: 'date' | 'amountPaise' | 'category' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
  includeVoid?: boolean;
}

export async function listTransactions(userId: string, query: ListTransactionsQuery) {
  const uid = new Types.ObjectId(userId);
  const filter: Record<string, unknown> = {
    userId: uid,
    isDeleted: false,
  };

  if (!query.includeVoid) {
    filter.status = 'active';
  }
  if (query.type) filter.type = query.type;
  if (query.category) filter.category = query.category;
  if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;

  if (query.startDate || query.endDate) {
    const dateRange: Record<string, Date> = {};
    if (query.startDate) dateRange.$gte = query.startDate;
    if (query.endDate) dateRange.$lte = query.endDate;
    filter.date = dateRange;
  } else if (query.year && query.month) {
    const start = new Date(Date.UTC(query.year, query.month - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(query.year, query.month, 1, 0, 0, 0, 0));
    filter.date = { $gte: start, $lt: end };
  } else if (query.year) {
    const start = new Date(Date.UTC(query.year, 0, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(query.year + 1, 0, 1, 0, 0, 0, 0));
    filter.date = { $gte: start, $lt: end };
  }

  if (query.search && query.search.trim()) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ description: regex }, { category: regex }, { notes: regex }];
  }

  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const sortField = query.sortBy ?? 'date';
  const sortDir = query.sortOrder === 'asc' ? 1 : -1;

  const [items, total] = await Promise.all([
    Transaction.find(filter)
      .sort({ [sortField]: sortDir, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(filter),
  ]);

  return {
    items: items.map((t) => toTransactionDto(t)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getTransactionById(userId: string, transactionId: string): Promise<TransactionDto> {
  const tx = await Transaction.findOne({
    _id: transactionId,
    userId: new Types.ObjectId(userId),
    isDeleted: false,
  }).lean();

  if (!tx) {
    throw new AppError('Transaction not found', 404, 'TRANSACTION_NOT_FOUND');
  }
  return toTransactionDto(tx);
}

export async function createTransaction(
  userId: string,
  input: {
    type: TransactionType;
    amountPaise: number;
    category: string;
    description: string;
    date: Date;
    paymentMethod?: PaymentMethod;
    notes?: string;
    isRefund?: boolean;
    receipt?: IReceiptAttachment | null;
  }
): Promise<TransactionDto> {
  const tx = await Transaction.create({
    userId: new Types.ObjectId(userId),
    type: input.type,
    amountPaise: input.amountPaise,
    category: input.category.trim(),
    description: input.description.trim(),
    date: input.date,
    paymentMethod: input.paymentMethod ?? 'UPI',
    notes: input.notes?.trim() ?? '',
    isRefund: Boolean(input.isRefund),
    receipt: input.receipt ?? null,
  });

  if (tx.type === 'expense') {
    await evaluateBudgetAlertsForMonth(
      userId,
      tx.date.getUTCFullYear(),
      tx.date.getUTCMonth() + 1
    );
  }

  return toTransactionDto(tx);
}

export async function updateTransaction(
  userId: string,
  transactionId: string,
  input: {
    type?: TransactionType;
    amountPaise?: number;
    category?: string;
    description?: string;
    date?: Date;
    paymentMethod?: PaymentMethod;
    notes?: string;
    isRefund?: boolean;
    status?: 'active' | 'void';
  }
): Promise<TransactionDto> {
  const tx = await Transaction.findOne({
    _id: transactionId,
    userId: new Types.ObjectId(userId),
    isDeleted: false,
  });

  if (!tx) {
    throw new AppError('Transaction not found', 404, 'TRANSACTION_NOT_FOUND');
  }

  const prevYear = tx.date.getUTCFullYear();
  const prevMonth = tx.date.getUTCMonth() + 1;

  if (input.type !== undefined) tx.type = input.type;
  if (input.amountPaise !== undefined) tx.amountPaise = input.amountPaise;
  if (input.category !== undefined) tx.category = input.category.trim();
  if (input.description !== undefined) tx.description = input.description.trim();
  if (input.date !== undefined) tx.date = input.date;
  if (input.paymentMethod !== undefined) tx.paymentMethod = input.paymentMethod;
  if (input.notes !== undefined) tx.notes = input.notes.trim();
  if (input.isRefund !== undefined) tx.isRefund = input.isRefund;
  if (input.status !== undefined) tx.status = input.status;

  await tx.save();

  await evaluateBudgetAlertsForMonth(userId, prevYear, prevMonth);
  const newYear = tx.date.getUTCFullYear();
  const newMonth = tx.date.getUTCMonth() + 1;
  if (newYear !== prevYear || newMonth !== prevMonth) {
    await evaluateBudgetAlertsForMonth(userId, newYear, newMonth);
  }

  return toTransactionDto(tx);
}

export async function attachReceiptToTransaction(
  userId: string,
  transactionId: string,
  receipt: IReceiptAttachment
): Promise<TransactionDto> {
  const tx = await Transaction.findOne({
    _id: transactionId,
    userId: new Types.ObjectId(userId),
    isDeleted: false,
  });

  if (!tx) {
    if (fs.existsSync(receipt.storagePath)) {
      fs.unlinkSync(receipt.storagePath);
    }
    throw new AppError('Transaction not found', 404, 'TRANSACTION_NOT_FOUND');
  }

  if (tx.receipt?.storagePath && fs.existsSync(tx.receipt.storagePath)) {
    fs.unlinkSync(tx.receipt.storagePath);
  }

  tx.receipt = receipt;
  await tx.save();
  return toTransactionDto(tx);
}

export async function getTransactionReceiptForOwner(
  userId: string,
  transactionId: string
): Promise<IReceiptAttachment> {
  const tx = await Transaction.findOne({
    _id: transactionId,
    userId: new Types.ObjectId(userId),
    isDeleted: false,
  }).lean();

  if (!tx || !tx.receipt) {
    throw new AppError('Receipt not found', 404, 'RECEIPT_NOT_FOUND');
  }

  if (!fs.existsSync(tx.receipt.storagePath)) {
    throw new AppError('Receipt file missing from storage', 404, 'RECEIPT_FILE_MISSING');
  }

  return tx.receipt;
}

export async function deleteTransaction(userId: string, transactionId: string): Promise<void> {
  const tx = await Transaction.findOne({
    _id: transactionId,
    userId: new Types.ObjectId(userId),
    isDeleted: false,
  });

  if (!tx) {
    throw new AppError('Transaction not found', 404, 'TRANSACTION_NOT_FOUND');
  }

  if (tx.receipt?.storagePath && fs.existsSync(tx.receipt.storagePath)) {
    fs.unlinkSync(tx.receipt.storagePath);
  }

  tx.isDeleted = true;
  tx.deletedAt = new Date();
  tx.receipt = null;
  await tx.save();

  if (tx.type === 'expense') {
    await evaluateBudgetAlertsForMonth(
      userId,
      tx.date.getUTCFullYear(),
      tx.date.getUTCMonth() + 1
    );
  }
}
