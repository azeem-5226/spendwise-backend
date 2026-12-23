import { Document, Types } from 'mongoose';
import { ISavingsGoal, SavingsGoal } from '../models/SavingsGoal';
import { AppError } from '../utils/appError';
import { calculateUtilizationPercent, paiseToRupees } from '../utils/money';
import { createNotification } from './notification.service';

export interface SavingsGoalDto {
  id: string;
  name: string;
  targetAmountPaise: number;
  targetAmount: number;
  currentAmountPaise: number;
  currentAmount: number;
  progressPercent: number;
  remainingAmountPaise: number;
  remainingAmount: number;
  targetDate: Date | null;
  description: string;
  status: 'active' | 'completed';
  completedAt: Date | null;
  contributions: Array<{
    id: string;
    amountPaise: number;
    amount: number;
    note: string;
    date: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

function toSavingsGoalDto(
  goal: ISavingsGoal | (Omit<ISavingsGoal, keyof Document> & { _id: Types.ObjectId })
): SavingsGoalDto {
  const remainingPaise = Math.max(0, goal.targetAmountPaise - goal.currentAmountPaise);
  return {
    id: goal._id.toString(),
    name: goal.name,
    targetAmountPaise: goal.targetAmountPaise,
    targetAmount: paiseToRupees(goal.targetAmountPaise),
    currentAmountPaise: goal.currentAmountPaise,
    currentAmount: paiseToRupees(goal.currentAmountPaise),
    progressPercent: Math.min(
      100,
      calculateUtilizationPercent(goal.currentAmountPaise, goal.targetAmountPaise)
    ),
    remainingAmountPaise: remainingPaise,
    remainingAmount: paiseToRupees(remainingPaise),
    targetDate: goal.targetDate ?? null,
    description: goal.description ?? '',
    status: goal.status,
    completedAt: goal.completedAt ?? null,
    contributions: (goal.contributions ?? []).map((c) => ({
      id: (c as { _id?: Types.ObjectId })._id?.toString() ?? '',
      amountPaise: c.amountPaise,
      amount: paiseToRupees(c.amountPaise),
      note: c.note ?? '',
      date: c.date,
    })),
    createdAt: goal.createdAt,
    updatedAt: goal.updatedAt,
  };
}

export async function listSavingsGoals(userId: string): Promise<SavingsGoalDto[]> {
  const goals = await SavingsGoal.find({ userId: new Types.ObjectId(userId) })
    .sort({ status: 1, createdAt: -1 })
    .lean();
  return goals.map((g) => toSavingsGoalDto(g));
}

export async function createSavingsGoal(
  userId: string,
  input: {
    name: string;
    targetAmountPaise: number;
    currentAmountPaise?: number;
    targetDate?: Date | null;
    description?: string;
  }
): Promise<SavingsGoalDto> {
  const initialAmount = input.currentAmountPaise ?? 0;
  const completed = initialAmount >= input.targetAmountPaise;
  const goal = await SavingsGoal.create({
    userId: new Types.ObjectId(userId),
    name: input.name.trim(),
    targetAmountPaise: input.targetAmountPaise,
    currentAmountPaise: initialAmount,
    targetDate: input.targetDate ?? null,
    description: input.description?.trim() ?? '',
    status: completed ? 'completed' : 'active',
    completedAt: completed ? new Date() : null,
    contributions:
      initialAmount > 0
        ? [{ amountPaise: initialAmount, note: 'Initial savings', date: new Date() }]
        : [],
  });

  if (completed) {
    await createNotification({
      userId,
      type: 'savings_goal',
      title: `Savings Goal Completed: ${goal.name}`,
      message: `Congratulations! You reached your savings target for "${goal.name}".`,
      metadata: { goalId: goal._id.toString() },
      dedupeKey: `goal-complete:${goal._id.toString()}`,
    });
  }

  return toSavingsGoalDto(goal);
}

export async function addSavingsContribution(
  userId: string,
  goalId: string,
  input: { amountPaise: number; note?: string; date?: Date }
): Promise<SavingsGoalDto> {
  const goal = await SavingsGoal.findOne({
    _id: goalId,
    userId: new Types.ObjectId(userId),
  });

  if (!goal) {
    throw new AppError('Savings goal not found', 404, 'SAVINGS_GOAL_NOT_FOUND');
  }

  const wasCompleted = goal.status === 'completed';
  goal.currentAmountPaise += input.amountPaise;
  goal.contributions.push({
    amountPaise: input.amountPaise,
    note: input.note?.trim() ?? '',
    date: input.date ?? new Date(),
  });

  if (goal.currentAmountPaise >= goal.targetAmountPaise && !wasCompleted) {
    goal.status = 'completed';
    goal.completedAt = new Date();
  }

  await goal.save();

  if (!wasCompleted && goal.status === 'completed') {
    await createNotification({
      userId,
      type: 'savings_goal',
      title: `Savings Goal Completed: ${goal.name}`,
      message: `You achieved 100% of your "${goal.name}" savings goal!`,
      metadata: { goalId: goal._id.toString() },
      dedupeKey: `goal-complete:${goal._id.toString()}`,
    });
  }

  return toSavingsGoalDto(goal);
}

export async function updateSavingsGoal(
  userId: string,
  goalId: string,
  input: {
    name?: string;
    targetAmountPaise?: number;
    targetDate?: Date | null;
    description?: string;
  }
): Promise<SavingsGoalDto> {
  const goal = await SavingsGoal.findOne({
    _id: goalId,
    userId: new Types.ObjectId(userId),
  });

  if (!goal) {
    throw new AppError('Savings goal not found', 404, 'SAVINGS_GOAL_NOT_FOUND');
  }

  if (input.name !== undefined) goal.name = input.name.trim();
  if (input.targetAmountPaise !== undefined) goal.targetAmountPaise = input.targetAmountPaise;
  if (input.targetDate !== undefined) goal.targetDate = input.targetDate;
  if (input.description !== undefined) goal.description = input.description.trim();

  if (goal.currentAmountPaise >= goal.targetAmountPaise) {
    goal.status = 'completed';
    goal.completedAt = goal.completedAt ?? new Date();
  } else {
    goal.status = 'active';
    goal.completedAt = null;
  }

  await goal.save();
  return toSavingsGoalDto(goal);
}

export async function deleteSavingsGoal(userId: string, goalId: string): Promise<void> {
  const deleted = await SavingsGoal.findOneAndDelete({
    _id: goalId,
    userId: new Types.ObjectId(userId),
  });
  if (!deleted) {
    throw new AppError('Savings goal not found', 404, 'SAVINGS_GOAL_NOT_FOUND');
  }
}
