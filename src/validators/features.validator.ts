import { z } from 'zod';
import { moneyAmountSchema, nonNegativeMoneySchema, paymentMethods } from './transaction.validator';

export const createSavingsGoalSchema = z.object({
  name: z.string().trim().min(1, 'Goal name is required').max(100),
  targetAmount: moneyAmountSchema,
  currentAmount: nonNegativeMoneySchema.optional().default(0),
  targetDate: z.coerce.date().nullable().optional(),
  description: z.string().trim().max(500).optional().default(''),
});

export const updateSavingsGoalSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  targetAmount: moneyAmountSchema.optional(),
  targetDate: z.coerce.date().nullable().optional(),
  description: z.string().trim().max(500).optional(),
});

export const contributeSavingsSchema = z.object({
  amount: moneyAmountSchema,
  note: z.string().trim().max(200).optional().default(''),
  date: z.coerce.date().optional(),
});

export const createRecurringSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  type: z.enum(['expense', 'income']).default('expense'),
  amount: moneyAmountSchema,
  category: z.string().trim().min(1, 'Category is required').max(60),
  paymentMethod: z.enum(paymentMethods).optional().default('Auto Debit'),
  frequency: z.enum(['daily', 'weekly', 'monthly']),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().nullable().optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateRecurringSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  type: z.enum(['expense', 'income']).optional(),
  amount: moneyAmountSchema.optional(),
  category: z.string().trim().min(1).max(60).optional(),
  paymentMethod: z.enum(paymentMethods).optional(),
  frequency: z.enum(['daily', 'weekly', 'monthly']).optional(),
  endDate: z.coerce.date().nullable().optional(),
  status: z.enum(['active', 'paused', 'completed']).optional(),
  notes: z.string().trim().max(500).optional(),
});
