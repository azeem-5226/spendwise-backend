import { NextFunction, Request, Response } from 'express';
import * as reportService from '../services/report.service';
import { AppError } from '../utils/appError';

const VALID_TYPES = new Set<reportService.ReportType>([
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'category',
  'income',
  'expense',
]);

function parseReportQuery(req: Request, typeOverride?: string): reportService.ReportQueryInput {
  const rawType = typeOverride ?? (req.query.type as string) ?? 'monthly';
  if (!VALID_TYPES.has(rawType as reportService.ReportType)) {
    throw new AppError('Invalid report type', 400, 'INVALID_REPORT_TYPE');
  }

  return {
    type: rawType as reportService.ReportType,
    year: req.query.year ? Number(req.query.year) : undefined,
    month: req.query.month ? Number(req.query.month) : undefined,
    date: req.query.date ? new Date(String(req.query.date)) : undefined,
    category: req.query.category ? String(req.query.category) : undefined,
  };
}

export async function monthly(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parseReportQuery(req, 'monthly');
    const { docData: _omit, ...report } = await reportService.generateReportData(req.user!.id, query);
    res.status(200).json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}

export async function yearly(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parseReportQuery(req, 'yearly');
    const { docData: _omit, ...report } = await reportService.generateReportData(req.user!.id, query);
    res.status(200).json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}

export async function summary(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parseReportQuery(req);
    const { docData: _omit, ...report } = await reportService.generateReportData(req.user!.id, query);
    res.status(200).json({ success: true, data: report });
  } catch (error) {
    next(error);
  }
}

export async function exportReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = parseReportQuery(req);
    const format = req.query.format === 'pdf' ? 'pdf' : 'csv';
    const file = await reportService.exportReportFile(req.user!.id, query, format);

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.status(200).send(file.buffer);
  } catch (error) {
    next(error);
  }
}
