import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export type SupportedCurrency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED' | 'SGD';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface IUserSettings extends Document {
  userId: Types.ObjectId;
  currency: SupportedCurrency;
  theme: ThemePreference;
  timezone: string;
  emailNotifications: boolean;
  budgetAlerts: boolean;
  recurringReminders: boolean;
  monthlySummaryEmail: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSettingsSchema = new Schema<IUserSettings>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    currency: {
      type: String,
      enum: ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'],
      default: 'INR',
    },
    theme: {
      type: String,
      enum: ['light', 'dark', 'system'],
      default: 'system',
    },
    timezone: {
      type: String,
      default: 'Asia/Kolkata',
      trim: true,
      maxlength: 64,
    },
    emailNotifications: {
      type: Boolean,
      default: true,
    },
    budgetAlerts: {
      type: Boolean,
      default: true,
    },
    recurringReminders: {
      type: Boolean,
      default: true,
    },
    monthlySummaryEmail: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    collection: 'user_settings',
  }
);

export const UserSettings: Model<IUserSettings> =
  (mongoose.models.UserSettings as Model<IUserSettings>) ||
  mongoose.model<IUserSettings>('UserSettings', userSettingsSchema);
