import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export type TransactionType = 'expense' | 'income';
export type PaymentMethod =
  | 'UPI'
  | 'Cash'
  | 'Debit Card'
  | 'Credit Card'
  | 'Net Banking'
  | 'Bank Transfer'
  | 'Wallet'
  | 'Auto Debit'
  | 'Other';

export interface IReceiptAttachment {
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  storagePath: string;
}

export interface ITransaction extends Document {
  userId: Types.ObjectId;
  type: TransactionType;
  amountPaise: number;
  category: string;
  categoryId?: Types.ObjectId | null;
  description: string;
  date: Date;
  paymentMethod: PaymentMethod;
  notes: string;
  receipt: IReceiptAttachment | null;
  isRefund: boolean;
  status: 'active' | 'void';
  isDeleted: boolean;
  deletedAt: Date | null;
  recurringId?: Types.ObjectId | null;
  recurringOccurrenceDate?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const receiptSchema = new Schema<IReceiptAttachment>(
  {
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    storagePath: { type: String, required: true },
  },
  { _id: false }
);

const transactionSchema = new Schema<ITransaction>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['expense', 'income'],
      required: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountPaise must be an integer',
      },
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      default: null,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    date: {
      type: Date,
      required: true,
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
      default: 'UPI',
    },
    notes: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
    receipt: {
      type: receiptSchema,
      default: null,
    },
    isRefund: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['active', 'void'],
      default: 'active',
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    recurringId: {
      type: Schema.Types.ObjectId,
      ref: 'RecurringTransaction',
      default: null,
    },
    recurringOccurrenceDate: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'transactions',
  }
);

transactionSchema.index({ userId: 1, isDeleted: 1, status: 1, date: -1 });
transactionSchema.index({ userId: 1, type: 1, isDeleted: 1, status: 1, date: -1 });
transactionSchema.index({ userId: 1, category: 1, date: -1 });
transactionSchema.index(
  { userId: 1, recurringId: 1, recurringOccurrenceDate: 1 },
  {
    unique: true,
    partialFilterExpression: {
      recurringId: { $type: 'objectId' },
      recurringOccurrenceDate: { $type: 'string' },
    },
  }
);

export const Transaction: Model<ITransaction> =
  (mongoose.models.Transaction as Model<ITransaction>) ||
  mongoose.model<ITransaction>('Transaction', transactionSchema);
