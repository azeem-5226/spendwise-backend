import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface ISavingsContribution {
  amountPaise: number;
  note: string;
  date: Date;
}

export interface ISavingsGoal extends Document {
  userId: Types.ObjectId;
  name: string;
  targetAmountPaise: number;
  currentAmountPaise: number;
  targetDate: Date | null;
  description: string;
  status: 'active' | 'completed';
  completedAt: Date | null;
  contributions: ISavingsContribution[];
  createdAt: Date;
  updatedAt: Date;
}

const contributionSchema = new Schema<ISavingsContribution>(
  {
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'amountPaise must be an integer' },
    },
    note: { type: String, default: '', trim: true, maxlength: 200 },
    date: { type: Date, default: () => new Date() },
  },
  { _id: true }
);

const savingsGoalSchema = new Schema<ISavingsGoal>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    targetAmountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'targetAmountPaise must be an integer' },
    },
    currentAmountPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'currentAmountPaise must be an integer' },
    },
    targetDate: {
      type: Date,
      default: null,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    status: {
      type: String,
      enum: ['active', 'completed'],
      default: 'active',
    },
    completedAt: {
      type: Date,
      default: null,
    },
    contributions: {
      type: [contributionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: 'savings_goals',
  }
);

savingsGoalSchema.index({ userId: 1, status: 1, createdAt: -1 });

export const SavingsGoal: Model<ISavingsGoal> =
  (mongoose.models.SavingsGoal as Model<ISavingsGoal>) ||
  mongoose.model<ISavingsGoal>('SavingsGoal', savingsGoalSchema);
