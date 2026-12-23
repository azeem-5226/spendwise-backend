import PDFDocument from 'pdfkit';
import { formatCurrencyFromPaise, paiseToRupees } from './money';
import { toIsoDateKey } from './dates';

export interface ReportTransactionRow {
  date: Date;
  description: string;
  category: string;
  type: 'expense' | 'income';
  paymentMethod: string;
  amountPaise: number;
  isRefund: boolean;
}

export interface ReportDocumentData {
  title: string;
  subtitle: string;
  userEmail: string;
  userName: string;
  currency: string;
  totalIncomePaise: number;
  totalExpensePaise: number;
  netBalancePaise: number;
  categoryTotals: Array<{ category: string; type: string; totalPaise: number }>;
  transactions: ReportTransactionRow[];
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildReportCsv(data: ReportDocumentData): string {
  const lines: string[] = [
    `SpendWise Financial Report,${escapeCsvCell(data.title)}`,
    `Account,${escapeCsvCell(`${data.userName} (${data.userEmail})`)}`,
    `Period,${escapeCsvCell(data.subtitle)}`,
    `Total Income,${paiseToRupees(data.totalIncomePaise).toFixed(2)} ${data.currency}`,
    `Total Expenses,${paiseToRupees(data.totalExpensePaise).toFixed(2)} ${data.currency}`,
    `Net Balance,${paiseToRupees(data.netBalancePaise).toFixed(2)} ${data.currency}`,
    '',
    'Date,Description,Category,Type,Payment Method,Refund,Amount',
  ];

  for (const tx of data.transactions) {
    const signedPaise = tx.isRefund ? -tx.amountPaise : tx.amountPaise;
    lines.push(
      [
        toIsoDateKey(new Date(tx.date)),
        escapeCsvCell(tx.description),
        escapeCsvCell(tx.category),
        tx.type,
        escapeCsvCell(tx.paymentMethod),
        tx.isRefund ? 'Yes' : 'No',
        paiseToRupees(signedPaise).toFixed(2),
      ].join(',')
    );
  }

  return lines.join('\r\n');
}

export function buildReportPdf(data: ReportDocumentData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).font('Helvetica-Bold').fillColor('#0f766e').text('SpendWise Financial Report');
    doc.moveDown(0.3);
    doc.fontSize(12).font('Helvetica-Bold').fillColor('#111827').text(data.title);
    doc.fontSize(10).font('Helvetica').fillColor('#4b5563').text(`${data.subtitle} • ${data.userName} (${data.userEmail})`);
    doc.moveDown(1);

    doc.fontSize(11).font('Helvetica-Bold').fillColor('#111827').text('Summary');
    doc.moveDown(0.3);
    doc.fontSize(10).font('Helvetica');
    doc.text(`Total Income:   ${formatCurrencyFromPaise(data.totalIncomePaise, data.currency)}`);
    doc.text(`Total Expenses: ${formatCurrencyFromPaise(data.totalExpensePaise, data.currency)}`);
    doc.text(`Net Balance:    ${formatCurrencyFromPaise(data.netBalancePaise, data.currency)}`);
    doc.moveDown(1);

    if (data.categoryTotals.length > 0) {
      doc.fontSize(11).font('Helvetica-Bold').text('Category Breakdown');
      doc.moveDown(0.3);
      doc.fontSize(9.5).font('Helvetica');
      for (const cat of data.categoryTotals.slice(0, 15)) {
        doc.text(
          `${cat.category} (${cat.type}): ${formatCurrencyFromPaise(cat.totalPaise, data.currency)}`
        );
      }
      doc.moveDown(1);
    }

    doc.fontSize(11).font('Helvetica-Bold').text(`Transactions (${data.transactions.length})`);
    doc.moveDown(0.4);
    doc.fontSize(9).font('Helvetica');

    for (const tx of data.transactions.slice(0, 100)) {
      const dateStr = toIsoDateKey(new Date(tx.date));
      const amtStr = formatCurrencyFromPaise(tx.isRefund ? -tx.amountPaise : tx.amountPaise, data.currency);
      doc.text(`${dateStr}  |  ${tx.type.toUpperCase()}  |  ${tx.category}  |  ${tx.description}  —  ${amtStr}`);
      if (doc.y > 760) {
        doc.addPage();
      }
    }

    if (data.transactions.length > 100) {
      doc.moveDown(0.5);
      doc.fontSize(9).fillColor('#6b7280').text(`Showing first 100 of ${data.transactions.length} transactions. Export CSV for full raw ledger.`);
    }

    doc.end();
  });
}
