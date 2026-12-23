import mongoose, { Document, Model, Schema, Types } from 'mongoose';
import { PaymentMethod, TransactionType } from './Transaction';

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly';
export type RecurringStatus = 'active' | 'paused' | 'completed';

export interface IRecurringTransaction extends Document {
  userId: Types.ObjectId;
  title: string;
  type: TransactionType;
  amountPaise: number;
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

const recurringTransactionSchema = new Schema<IRecurringTransaction>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    type: {
      type: String,
      enum: ['expense', 'income'],
      default: 'expense',
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'amountPaise must be an integer' },
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    paymentMethod: {
      type: String,
      enum: [
        'UPI',
        'Cash',
        'Debit Card',
        'Credit Card',
        'Net Banking',
        'Bank Transfer',
        'Wallet',
        'Auto Debit',
        'Other',
      ],
      default: 'Auto Debit',
    },
    frequency: {
      type: String,
      enum: ['daily', 'weekly', 'monthly'],
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      default: null,
    },
    nextPaymentDate: {
      type: Date,
      required: true,
    },
    lastGeneratedDate: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'paused', 'completed'],
      default: 'active',
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    collection: 'recurring_transactions',
  }
);

recurringTransactionSchema.index({ status: 1, nextPaymentDate: 1 });
recurringTransactionSchema.index({ userId: 1, status: 1 });

export const RecurringTransaction: Model<IRecurringTransaction> =
  (mongoose.models.RecurringTransaction as Model<IRecurringTransaction>) ||
  mongoose.model<IRecurringTransaction>('RecurringTransaction', recurringTransactionSchema);
