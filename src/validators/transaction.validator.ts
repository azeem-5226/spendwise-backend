import { z } from 'zod';
import { toPaise } from '../utils/money';

export const moneyAmountSchema = z
  .union([z.number(), z.string()])
  .transform((val, ctx) => {
    try {
      const paise = toPaise(val);
      if (paise <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Amount must be greater than 0' });
        return z.NEVER;
      }
      return paise;
    } catch (e) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: e instanceof Error ? e.message : 'Invalid amount',
      });
      return z.NEVER;
    }
  });

export const nonNegativeMoneySchema = z
  .union([z.number(), z.string()])
  .transform((val, ctx) => {
    try {
      const paise = toPaise(val);
      if (paise < 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Amount cannot be negative' });
        return z.NEVER;
      }
      return paise;
    } catch (e) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: e instanceof Error ? e.message : 'Invalid amount',
      });
      return z.NEVER;
    }
  });

export const paymentMethods = [
  'UPI',
  'Cash',
  'Debit Card',
  'Credit Card',
  'Net Banking',
  'Bank Transfer',
  'Wallet',
  'Auto Debit',
  'Other',
] as const;

export const createTransactionSchema = z.object({
  type: z.enum(['expense', 'income']).default('expense'),
  amount: moneyAmountSchema,
  category: z.string().trim().min(1, 'Category is required').max(60),
  description: z.string().trim().min(1, 'Description is required').max(200),
  date: z.coerce.date(),
  paymentMethod: z.enum(paymentMethods).optional().default('UPI'),
  notes: z.string().trim().max(1000).optional().default(''),
  isRefund: z
    .union([z.boolean(), z.string().transform((v) => v === 'true')])
    .optional()
    .default(false),
});

export const updateTransactionSchema = z.object({
  type: z.enum(['expense', 'income']).optional(),
  amount: moneyAmountSchema.optional(),
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().min(1).max(200).optional(),
  date: z.coerce.date().optional(),
  paymentMethod: z.enum(paymentMethods).optional(),
  notes: z.string().trim().max(1000).optional(),
  isRefund: z.boolean().optional(),
  status: z.enum(['active', 'void']).optional(),
});

export const listTransactionsQuerySchema = z.object({
  type: z.enum(['expense', 'income']).optional(),
  category: z.string().trim().optional(),
  paymentMethod: z.string().trim().optional(),
  search: z.string().trim().optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  sortBy: z.enum(['date', 'amountPaise', 'category', 'createdAt']).optional().default('date'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  includeVoid: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(50),
  type: z.enum(['expense', 'income']),
  color: z.string().trim().max(32).optional(),
  icon: z.string().trim().max(40).optional(),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  color: z.string().trim().max(32).optional(),
  icon: z.string().trim().max(40).optional(),
  isArchived: z.boolean().optional(),
});

export const createBudgetSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(2100),
  totalLimit: nonNegativeMoneySchema,
  categoryLimits: z
    .array(
      z.object({
        category: z.string().trim().min(1).max(60),
        limit: nonNegativeMoneySchema,
      })
    )
    .optional()
    .default([]),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateBudgetSchema = z.object({
  totalLimit: nonNegativeMoneySchema.optional(),
  categoryLimits: z
    .array(
      z.object({
        category: z.string().trim().min(1).max(60),
        limit: nonNegativeMoneySchema,
      })
    )
    .optional(),
  notes: z.string().trim().max(500).optional(),
});
