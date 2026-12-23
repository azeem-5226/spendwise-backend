import { Types } from 'mongoose';
import { Category, CategoryType, ICategory } from '../models/Category';
import { AppError } from '../utils/appError';

export const DEFAULT_EXPENSE_CATEGORIES: Array<{ name: string; color: string; icon: string }> = [
  { name: 'Food', color: '#f97316', icon: 'utensils' },
  { name: 'Travel', color: '#0ea5e9', icon: 'plane' },
  { name: 'Shopping', color: '#ec4899', icon: 'shopping-bag' },
  { name: 'Rent', color: '#8b5cf6', icon: 'home' },
  { name: 'Electricity', color: '#eab308', icon: 'zap' },
  { name: 'Internet', color: '#06b6d4', icon: 'wifi' },
  { name: 'Medical', color: '#ef4444', icon: 'heart-pulse' },
  { name: 'Education', color: '#3b82f6', icon: 'graduation-cap' },
  { name: 'Entertainment', color: '#a855f7', icon: 'film' },
  { name: 'Groceries', color: '#22c55e', icon: 'shopping-cart' },
  { name: 'Other', color: '#64748b', icon: 'tag' },
];

export const DEFAULT_INCOME_CATEGORIES: Array<{ name: string; color: string; icon: string }> = [
  { name: 'Monthly Salary', color: '#10b981', icon: 'briefcase' },
  { name: 'Freelance', color: '#14b8a6', icon: 'laptop' },
  { name: 'Business', color: '#0ea5e9', icon: 'building-2' },
  { name: 'Investments', color: '#6366f1', icon: 'trending-up' },
  { name: 'Other Income', color: '#64748b', icon: 'wallet' },
];

export async function seedDefaultCategoriesForUser(userId: string | Types.ObjectId): Promise<void> {
  const uid = typeof userId === 'string' ? new Types.ObjectId(userId) : userId;
  const docs = [
    ...DEFAULT_EXPENSE_CATEGORIES.map((c) => ({
      userId: uid,
      name: c.name,
      nameLower: c.name.toLowerCase(),
      type: 'expense' as CategoryType,
      color: c.color,
      icon: c.icon,
      isDefault: true,
      isArchived: false,
    })),
    ...DEFAULT_INCOME_CATEGORIES.map((c) => ({
      userId: uid,
      name: c.name,
      nameLower: c.name.toLowerCase(),
      type: 'income' as CategoryType,
      color: c.color,
      icon: c.icon,
      isDefault: true,
      isArchived: false,
    })),
  ];

  await Category.insertMany(docs, { ordered: false }).catch(() => {
    // Ignore duplicate key errors on idempotent seeding
  });
}

export async function listCategories(
  userId: string,
  type?: CategoryType,
  includeArchived = false
): Promise<ICategory[]> {
  const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
  if (type) filter.type = type;
  if (!includeArchived) filter.isArchived = false;
  return Category.find(filter).sort({ isDefault: -1, name: 1 }).lean<ICategory[]>();
}

export async function createCategory(
  userId: string,
  input: { name: string; type: CategoryType; color?: string; icon?: string }
): Promise<ICategory> {
  const existing = await Category.findOne({
    userId: new Types.ObjectId(userId),
    type: input.type,
    nameLower: input.name.trim().toLowerCase(),
  });
  if (existing) {
    if (existing.isArchived) {
      existing.isArchived = false;
      existing.color = input.color ?? existing.color;
      existing.icon = input.icon ?? existing.icon;
      await existing.save();
      return existing.toObject();
    }
    throw new AppError('Category already exists for this type', 409, 'CATEGORY_EXISTS');
  }

  const created = await Category.create({
    userId: new Types.ObjectId(userId),
    name: input.name.trim(),
    type: input.type,
    color: input.color ?? '#10b981',
    icon: input.icon ?? 'tag',
    isDefault: false,
  });

  return created.toObject();
}

export async function updateCategory(
  userId: string,
  categoryId: string,
  input: { name?: string; color?: string; icon?: string; isArchived?: boolean }
): Promise<ICategory> {
  const category = await Category.findOne({
    _id: categoryId,
    userId: new Types.ObjectId(userId),
  });
  if (!category) {
    throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  }

  if (input.name && input.name.trim().toLowerCase() !== category.nameLower) {
    const duplicate = await Category.findOne({
      userId: new Types.ObjectId(userId),
      type: category.type,
      nameLower: input.name.trim().toLowerCase(),
      _id: { $ne: category._id },
    });
    if (duplicate) {
      throw new AppError('Category name already exists', 409, 'CATEGORY_EXISTS');
    }
    category.name = input.name.trim();
  }
  if (input.color !== undefined) category.color = input.color;
  if (input.icon !== undefined) category.icon = input.icon;
  if (input.isArchived !== undefined) category.isArchived = input.isArchived;

  await category.save();
  return category.toObject();
}

export async function deleteCategory(userId: string, categoryId: string): Promise<void> {
  const deleted = await Category.findOneAndDelete({
    _id: categoryId,
    userId: new Types.ObjectId(userId),
  });
  if (!deleted) {
    throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
  }
}
