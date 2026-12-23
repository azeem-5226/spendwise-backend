import { Document, Types } from 'mongoose';
import {
  IRecurringTransaction,
  RecurrenceFrequency,
  RecurringStatus,
  RecurringTransaction,
} from '../models/RecurringTransaction';
import { PaymentMethod, Transaction, TransactionType } from '../models/Transaction';
import { AppError } from '../utils/appError';
import { addFrequency, toIsoDateKey } from '../utils/dates';
import { paiseToRupees } from '../utils/money';
import { evaluateBudgetAlertsForMonth } from './budget.service';
import { createNotification } from './notification.service';

export interface RecurringDto {
  id: string;
  title: string;
  type: TransactionType;
  amountPaise: number;
  amount: number;
  category: string;
  paymentMethod: PaymentMethod;
  frequency: RecurrenceFrequency;
  startDate: Date;
  endDate: Date | null;
  nextPaymentDate: Date;
  lastGeneratedDate: Date | null;
  status: RecurringStatus;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

function toRecurringDto(
  doc: IRecurringTransaction | (Omit<IRecurringTransaction, keyof Document> & { _id: Types.ObjectId })
): RecurringDto {
  return {
    id: doc._id.toString(),
    title: doc.title,
    type: doc.type,
    amountPaise: doc.amountPaise,
    amount: paiseToRupees(doc.amountPaise),
    category: doc.category,
    paymentMethod: doc.paymentMethod,
    frequency: doc.frequency,
    startDate: doc.startDate,
    endDate: doc.endDate ?? null,
    nextPaymentDate: doc.nextPaymentDate,
    lastGeneratedDate: doc.lastGeneratedDate ?? null,
    status: doc.status,
    notes: doc.notes ?? '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function listRecurringTransactions(userId: string): Promise<RecurringDto[]> {
  const items = await RecurringTransaction.find({ userId: new Types.ObjectId(userId) })
    .sort({ status: 1, nextPaymentDate: 1 })
    .lean();
  return items.map((r) => toRecurringDto(r));
}

export async function createRecurringTransaction(
  userId: string,
  input: {
    title: string;
    type: TransactionType;
    amountPaise: number;
    category: string;
    paymentMethod?: PaymentMethod;
    frequency: RecurrenceFrequency;
    startDate: Date;
    endDate?: Date | null;
    notes?: string;
  }
): Promise<RecurringDto> {
  if (input.endDate && input.endDate < input.startDate) {
    throw new AppError('End date cannot be earlier than start date', 400, 'INVALID_DATE_RANGE');
  }

  const created = await RecurringTransaction.create({
    userId: new Types.ObjectId(userId),
    title: input.title.trim(),
    type: input.type,
    amountPaise: input.amountPaise,
    category: input.category.trim(),
    paymentMethod: input.paymentMethod ?? 'Auto Debit',
    frequency: input.frequency,
    startDate: input.startDate,
    endDate: input.endDate ?? null,
    nextPaymentDate: input.startDate,
    status: 'active',
    notes: input.notes?.trim() ?? '',
  });

  return toRecurringDto(created);
}

export async function updateRecurringTransaction(
  userId: string,
  recurringId: string,
  input: {
    title?: string;
    type?: TransactionType;
    amountPaise?: number;
    category?: string;
    paymentMethod?: PaymentMethod;
    frequency?: RecurrenceFrequency;
    endDate?: Date | null;
    status?: RecurringStatus;
    notes?: string;
  }
): Promise<RecurringDto> {
  const rec = await RecurringTransaction.findOne({
    _id: recurringId,
    userId: new Types.ObjectId(userId),
  });

  if (!rec) {
    throw new AppError('Recurring payment not found', 404, 'RECURRING_NOT_FOUND');
  }

  if (input.title !== undefined) rec.title = input.title.trim();
  if (input.type !== undefined) rec.type = input.type;
  if (input.amountPaise !== undefined) rec.amountPaise = input.amountPaise;
  if (input.category !== undefined) rec.category = input.category.trim();
  if (input.paymentMethod !== undefined) rec.paymentMethod = input.paymentMethod;
  if (input.frequency !== undefined) rec.frequency = input.frequency;
  if (input.endDate !== undefined) rec.endDate = input.endDate;
  if (input.status !== undefined) rec.status = input.status;
  if (input.notes !== undefined) rec.notes = input.notes.trim();

  await rec.save();
  return toRecurringDto(rec);
}

export async function togglePauseRecurring(userId: string, recurringId: string): Promise<RecurringDto> {
  const rec = await RecurringTransaction.findOne({
    _id: recurringId,
    userId: new Types.ObjectId(userId),
  });

  if (!rec) {
    throw new AppError('Recurring payment not found', 404, 'RECURRING_NOT_FOUND');
  }

  if (rec.status === 'completed') {
    throw new AppError('Completed recurring payments cannot be resumed', 400, 'RECURRING_COMPLETED');
  }

  rec.status = rec.status === 'paused' ? 'active' : 'paused';
  await rec.save();
  return toRecurringDto(rec);
}

export async function deleteRecurringTransaction(userId: string, recurringId: string): Promise<void> {
  const deleted = await RecurringTransaction.findOneAndDelete({
    _id: recurringId,
    userId: new Types.ObjectId(userId),
  });
  if (!deleted) {
    throw new AppError('Recurring payment not found', 404, 'RECURRING_NOT_FOUND');
  }
}

/**
 * Idempotently generates due recurring transactions up to `asOfDate`.
 * Scoped either to a specific userId (manual trigger) or across all users (cron runner).
 * Partial unique index (userId, recurringId, recurringOccurrenceDate) guarantees zero duplicates.
 */
export async function processDueRecurringTransactions(
  asOfDate = new Date(),
  userId?: string
): Promise<{ generatedCount: number }> {
  const endOfAsOf = new Date(
    Date.UTC(
      asOfDate.getUTCFullYear(),
      asOfDate.getUTCMonth(),
      asOfDate.getUTCDate(),
      23,
      59,
      59,
      999
    )
  );

  const filter: Record<string, unknown> = {
    status: 'active',
    nextPaymentDate: { $lte: endOfAsOf },
  };
  if (userId) {
    filter.userId = new Types.ObjectId(userId);
  }

  const dueItems = await RecurringTransaction.find(filter);
  let generatedCount = 0;

  for (const rec of dueItems) {
    let iterations = 0;
    const maxCatchup = 31; // safety guard against unbounded loops

    while (rec.status === 'active' && rec.nextPaymentDate <= endOfAsOf && iterations < maxCatchup) {
      iterations += 1;
      if (rec.endDate && rec.nextPaymentDate > rec.endDate) {
        rec.status = 'completed';
        break;
      }

      const occurrenceKey = toIsoDateKey(rec.nextPaymentDate);
      try {
        await Transaction.create({
          userId: rec.userId,
          type: rec.type,
          amountPaise: rec.amountPaise,
          category: rec.category,
          description: `${rec.title} (Recurring)`,
          date: rec.nextPaymentDate,
          paymentMethod: rec.paymentMethod,
          notes: rec.notes,
          recurringId: rec._id,
          recurringOccurrenceDate: occurrenceKey,
        });
        generatedCount += 1;

        if (rec.type === 'expense') {
          await evaluateBudgetAlertsForMonth(
            rec.userId.toString(),
            rec.nextPaymentDate.getUTCFullYear(),
            rec.nextPaymentDate.getUTCMonth() + 1
          );
        }
      } catch (err: unknown) {
        // Duplicate occurrence key -> already generated idempotently; advance nextPaymentDate cleanly
        if (
          !(typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000)
        ) {
          throw err;
        }
      }

      rec.lastGeneratedDate = rec.nextPaymentDate;
      const nextDate = addFrequency(rec.nextPaymentDate, rec.frequency);
      if (rec.endDate && nextDate > rec.endDate) {
        rec.status = 'completed';
      } else {
        rec.nextPaymentDate = nextDate;
      }
    }

    await rec.save();
  }

  // Send upcoming reminder notifications for payments due within next 3 days
  const reminderCutoff = new Date(endOfAsOf.getTime() + 3 * 24 * 60 * 60 * 1000);
  const upcomingFilter: Record<string, unknown> = {
    status: 'active',
    nextPaymentDate: { $gt: endOfAsOf, $lte: reminderCutoff },
  };
  if (userId) upcomingFilter.userId = new Types.ObjectId(userId);

  const upcoming = await RecurringTransaction.find(upcomingFilter).lean();
  for (const rec of upcoming) {
    const dateKey = toIsoDateKey(rec.nextPaymentDate);
    await createNotification({
      userId: rec.userId.toString(),
      type: 'recurring_reminder',
      title: `Upcoming Recurring Payment: ${rec.title}`,
      message: `${rec.title} (${rec.category}) is scheduled for ${dateKey}.`,
      metadata: { recurringId: rec._id.toString(), dueDate: dateKey },
      dedupeKey: `recurring-reminder:${rec._id.toString()}:${dateKey}`,
    });
  }

  return { generatedCount };
}
