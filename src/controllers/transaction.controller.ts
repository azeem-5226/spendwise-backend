import { NextFunction, Request, Response } from 'express';
import { IReceiptAttachment } from '../models/Transaction';
import * as transactionService from '../services/transaction.service';
import { AppError } from '../utils/appError';

function mapFileToReceipt(file?: Express.Multer.File): IReceiptAttachment | null {
  if (!file) return null;
  return {
    filename: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    storagePath: file.path,
  };
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await transactionService.listTransactions(
      req.user!.id,
      req.query as unknown as transactionService.ListTransactionsQuery
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function listIncome(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await transactionService.listTransactions(req.user!.id, {
      ...(req.query as unknown as transactionService.ListTransactionsQuery),
      type: 'income',
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const transaction = await transactionService.getTransactionById(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, data: { transaction } });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const receipt = mapFileToReceipt(req.file);
    const transaction = await transactionService.createTransaction(req.user!.id, {
      type: req.body.type,
      amountPaise: req.body.amount,
      category: req.body.category,
      description: req.body.description,
      date: req.body.date,
      paymentMethod: req.body.paymentMethod,
      notes: req.body.notes,
      isRefund: req.body.isRefund,
      receipt,
    });
    res.status(201).json({ success: true, data: { transaction } });
  } catch (error) {
    next(error);
  }
}

export async function createIncome(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const receipt = mapFileToReceipt(req.file);
    const transaction = await transactionService.createTransaction(req.user!.id, {
      type: 'income',
      amountPaise: req.body.amount,
      category: req.body.category,
      description: req.body.description,
      date: req.body.date,
      paymentMethod: req.body.paymentMethod,
      notes: req.body.notes,
      isRefund: req.body.isRefund,
      receipt,
    });
    res.status(201).json({ success: true, data: { transaction } });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const transaction = await transactionService.updateTransaction(req.user!.id, String(req.params.id), {
      ...(req.body.type !== undefined ? { type: req.body.type } : {}),
      ...(req.body.amount !== undefined ? { amountPaise: req.body.amount } : {}),
      ...(req.body.category !== undefined ? { category: req.body.category } : {}),
      ...(req.body.description !== undefined ? { description: req.body.description } : {}),
      ...(req.body.date !== undefined ? { date: req.body.date } : {}),
      ...(req.body.paymentMethod !== undefined ? { paymentMethod: req.body.paymentMethod } : {}),
      ...(req.body.notes !== undefined ? { notes: req.body.notes } : {}),
      ...(req.body.isRefund !== undefined ? { isRefund: req.body.isRefund } : {}),
      ...(req.body.status !== undefined ? { status: req.body.status } : {}),
    });
    res.status(200).json({ success: true, data: { transaction } });
  } catch (error) {
    next(error);
  }
}

export async function uploadReceipt(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError('Receipt file is required', 400, 'RECEIPT_REQUIRED');
    }
    const transaction = await transactionService.attachReceiptToTransaction(
      req.user!.id,
      String(req.params.id),
      mapFileToReceipt(req.file)!
    );
    res.status(200).json({ success: true, data: { transaction } });
  } catch (error) {
    next(error);
  }
}

export async function downloadReceipt(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const receipt = await transactionService.getTransactionReceiptForOwner(
      req.user!.id,
      String(req.params.id)
    );
    res.setHeader('Content-Type', receipt.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${receipt.originalName.replace(/"/g, '')}"`);
    res.sendFile(receipt.storagePath);
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await transactionService.deleteTransaction(req.user!.id, String(req.params.id));
    res.status(200).json({ success: true, message: 'Transaction deleted' });
  } catch (error) {
    next(error);
  }
}
