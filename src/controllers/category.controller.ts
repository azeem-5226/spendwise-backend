import { NextFunction, Request, Response } from 'express';
import { CategoryType } from '../models/Category';
import * as categoryService from '../services/category.service';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const type = req.query.type as CategoryType | undefined;
    const includeArchived = req.query.includeArchived === 'true';
    const categories = await categoryService.listCategories(req.user!.id, type, includeArchived);
    res.status(200).json({
      success: true,
      data: {
        categories: categories.map((c) => ({
          id: c._id.toString(),
          name: c.name,
          type: c.type,
          color: c.color,
          icon: c.icon,
          isDefault: c.isDefault,
          isArchived: c.isArchived,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const c = await categoryService.createCategory(req.user!.id, req.body);
    res.status(201).json({
      success: true,
      data: {
        category: {
          id: c._id.toString(),
          name: c.name,
          type: c.type,
          color: c.color,
          icon: c.icon,
          isDefault: c.isDefault,
          isArchived: c.isArchived,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const c = await categoryService.updateCategory(req.user!.id, String(req.params.id), req.body);
    res.status(200).json({
      success: true,
      data: {
        category: {
          id: c._id.toString(),
          name: c.name,
          type: c.type,
          color: c.color,
          icon: c.icon,
          isDefault: c.isDefault,
          isArchived: c.isArchived,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await categoryService.deleteCategory(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, message: 'Category deleted' });
  } catch (error) {
    next(error);
  }
}
