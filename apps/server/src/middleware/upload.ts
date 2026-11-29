import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { TextDecoder } from 'util';
import type { Response } from 'express';
import multer from 'multer';
import { env } from '../config/env';
import { ApiError } from '../utils/apiError';

fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

const MIME_TO_EXTENSION: Record<string, string> = {
  'application/json': '.json',
  'application/msword': '.doc',
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/x-zip-compressed': '.zip',
  'application/zip': '.zip',
  'image/gif': '.gif',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'text/csv': '.csv',
  'text/plain': '.txt',
};

const ALLOWED_UPLOAD_MIME_TYPES = new Set(Object.keys(MIME_TO_EXTENSION));
const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const AVATAR_ERROR = 'Profile photo must be a JPG, PNG, WEBP or GIF image';
const DOCUMENT_ERROR = 'Unsupported file type';

const startsWith = (buffer: Buffer, bytes: number[]) => bytes.every((byte, index) => buffer[index] === byte);

const isZip = (buffer: Buffer) =>
  startsWith(buffer, [0x50, 0x4b, 0x03, 0x04]) ||
  startsWith(buffer, [0x50, 0x4b, 0x05, 0x06]) ||
  startsWith(buffer, [0x50, 0x4b, 0x07, 0x08]);

const MAGIC_CHECKS: Record<string, (buffer: Buffer) => boolean> = {
  'application/json': (buffer) => !startsWith(buffer, [0x3c]),
  'application/msword': (buffer) => startsWith(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  'application/pdf': (buffer) => startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]),
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': isZip,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': isZip,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': isZip,
  'application/x-zip-compressed': isZip,
  'application/zip': isZip,
  'image/gif': (buffer) => startsWith(buffer, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWith(buffer, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]),
  'image/jpeg': (buffer) => startsWith(buffer, [0xff, 0xd8, 0xff]),
  'image/png': (buffer) => startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/webp': (buffer) => startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && buffer.toString('ascii', 8, 12) === 'WEBP',
  'text/csv': (buffer) => !startsWith(buffer, [0x3c]) && !buffer.includes(0),
  'text/plain': (buffer) => !startsWith(buffer, [0x3c]) && !buffer.includes(0),
};

function validateFileContents(mimeType: string, buffer: Buffer): void {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(mimeType)) throw ApiError.badRequest(DOCUMENT_ERROR);
  const check = MAGIC_CHECKS[mimeType];
  if (check && !check(buffer)) throw ApiError.badRequest('File contents do not match the declared type');
  if (mimeType === 'application/json' || mimeType.startsWith('text/')) {
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw ApiError.badRequest('Text files must be valid UTF-8');
    }
  }
}

function createStorage(allowedTypes: Set<string>): multer.StorageEngine {
  return {
    _handleFile(_req, file, cb) {
      if (!allowedTypes.has(file.mimetype)) {
        cb(ApiError.badRequest(allowedTypes === AVATAR_MIME_TYPES ? AVATAR_ERROR : DOCUMENT_ERROR));
        return;
      }

      const chunks: Buffer[] = [];
      let size = 0;
      let settled = false;
      const finish = (error?: unknown, info?: Partial<Express.Multer.File>) => {
        if (settled) return;
        settled = true;
        cb(error, info);
      };

      file.stream.on('data', (chunk: Buffer) => {
        size += chunk.length;
        chunks.push(chunk);
      });
      file.stream.on('error', (error) => finish(error));
      file.stream.on('end', () => {
        void (async () => {
          try {
            const buffer = Buffer.concat(chunks, size);
            validateFileContents(file.mimetype, buffer);
            const filename = `${Date.now()}-${randomUUID()}${MIME_TO_EXTENSION[file.mimetype]}`;
            const fullPath = path.join(env.UPLOAD_DIR, filename);
            await fs.promises.writeFile(fullPath, buffer, { mode: 0o600 });
            finish(undefined, {
              filename,
              path: fullPath,
              destination: env.UPLOAD_DIR,
              size: buffer.length,
              mimetype: file.mimetype,
            });
          } catch (error) {
            finish(error);
          }
        })();
      });
    },
    _removeFile(_req, file, cb) {
      fs.promises.unlink(file.path).then(() => cb(null)).catch((error) => cb(error as Error));
    },
  };
}

function createUpload(allowedTypes: Set<string>, maxFileSize: number, files: number, errorMessage: string) {
  return multer({
    storage: createStorage(allowedTypes),
    limits: { fileSize: maxFileSize, files },
    fileFilter: (_req, file, cb) => {
      if (!allowedTypes.has(file.mimetype)) return cb(ApiError.badRequest(errorMessage));
      cb(null, true);
    },
  });
}

export const upload = createUpload(ALLOWED_UPLOAD_MIME_TYPES, 25 * 1024 * 1024, 5, DOCUMENT_ERROR);

export const avatarUpload = createUpload(AVATAR_MIME_TYPES, 2 * 1024 * 1024, 1, AVATAR_ERROR);

export function safeContentType(mimeType?: string, filePath?: string): string {
  if (mimeType && ALLOWED_UPLOAD_MIME_TYPES.has(mimeType)) return mimeType;
  const rawExtension = path.extname(filePath ?? '').toLowerCase();
  const extension = rawExtension === '.jpeg' ? '.jpg' : rawExtension;
  const match = Object.entries(MIME_TO_EXTENSION).find(([, ext]) => ext === extension);
  return match?.[0] ?? 'application/octet-stream';
}

export function setSafeDownloadHeaders(
  res: Response,
  contentType: string,
  filename: string,
  disposition: 'attachment' | 'inline' = 'attachment',
): void {
  const safeName = filename.split(/[\\/]/).pop()?.replace(/[\r\n"]/g, '').replace(/[^\x20-\x7e]/g, '_') || 'download';
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
}

export const uploadsDir = env.UPLOAD_DIR;
