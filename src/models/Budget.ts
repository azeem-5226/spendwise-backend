import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface ICategoryLimit {
  category: string;
  limitPaise: number;
}

export interface IBudget extends Document {
  userId: Types.ObjectId;
  month: number;
  year: number;
  totalLimitPaise: number;
  categoryLimits: ICategoryLimit[];
  triggeredAlerts: number[];
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const categoryLimitSchema = new Schema<ICategoryLimit>(
  {
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    limitPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'limitPaise must be an integer',
      },
    },
  },
  { _id: false }
);

const budgetSchema = new Schema<IBudget>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    month: {
      type: Number,
      required: true,
      min: 1,
      max: 12,
      validate: { validator: Number.isInteger, message: 'month must be an integer' },
    },
    year: {
      type: Number,
      required: true,
      min: 2000,
      max: 2100,
      validate: { validator: Number.isInteger, message: 'year must be an integer' },
    },
    totalLimitPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'totalLimitPaise must be an integer',
      },
    },
    categoryLimits: {
      type: [categoryLimitSchema],
      default: [],
    },
    triggeredAlerts: {
      type: [Number],
      default: [],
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
    collection: 'budgets',
  }
);

budgetSchema.index({ userId: 1, year: 1, month: 1 }, { unique: true });

export const Budget: Model<IBudget> =
  (mongoose.models.Budget as Model<IBudget>) || mongoose.model<IBudget>('Budget', budgetSchema);
