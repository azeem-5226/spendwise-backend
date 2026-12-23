import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export type CategoryType = 'expense' | 'income';

export interface ICategory extends Document {
  userId: Types.ObjectId;
  name: string;
  nameLower: string;
  type: CategoryType;
  color: string;
  icon: string;
  isDefault: boolean;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<ICategory>(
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
      maxlength: 50,
    },
    nameLower: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['expense', 'income'],
      required: true,
    },
    color: {
      type: String,
      default: '#10b981',
      trim: true,
      maxlength: 32,
    },
    icon: {
      type: String,
      default: 'tag',
      trim: true,
      maxlength: 40,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: 'categories',
  }
);

categorySchema.pre('validate', function (next) {
  if (this.name) {
    this.nameLower = this.name.trim().toLowerCase();
  }
  next();
});

categorySchema.index({ userId: 1, type: 1, nameLower: 1 }, { unique: true });

export const Category: Model<ICategory> =
  (mongoose.models.Category as Model<ICategory>) ||
  mongoose.model<ICategory>('Category', categorySchema);
