import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { env } from '../config/env';
import { Setting } from '../models/Setting';

export async function generatePdf(
  filename: string,
  build: (doc: PDFKit.PDFDocument, ctx: { companyName: string; currencySymbol: string }) => void,
): Promise<string> {
  const setting = await Setting.findOne({ key: 'main' }).lean();
  const output = path.join(env.UPLOAD_DIR, filename);
  fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  const stream = fs.createWriteStream(output);
  doc.pipe(stream);
  build(doc, {
    companyName: setting?.companyName || 'TeamRefine Solutions',
    currencySymbol: setting?.currencySymbol || '₹',
  });
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
  return output;
}

export function money(value: number, symbol: string): string {
  return `${symbol}${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
