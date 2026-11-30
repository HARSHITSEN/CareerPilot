import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';
import path from 'node:path';

export type DocumentKind = 'pdf' | 'docx';

export class ExtractionError extends Error {}

/** Resolves to apps/backend/scripts from both src/ (ts) and dist/ (compiled). */
const SCRIPT = path.resolve(__dirname, '..', '..', 'scripts', 'extract-text.mjs');

/**
 * Extracts plain text from an uploaded document in an isolated child process
 * (256 MB heap cap, 20 s timeout). The API process never parses untrusted binaries itself.
 */
@Injectable()
export class DocumentExtractorService {
  private readonly logger = new Logger(DocumentExtractorService.name);

  extract(filePath: string, kind: DocumentKind, timeoutMs = 20_000): Promise<{ text: string; pages: number | null }> {
    return new Promise((resolve, reject) => {
      execFile(
        process.execPath,
        ['--max-old-space-size=256', SCRIPT, filePath, kind],
        { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true, env: { NODE_ENV: 'production', PATH: process.env['PATH'] ?? '' } },
        (err, stdout) => {
          let payload: { text?: string; pages?: number | null; error?: string } | null = null;
          try {
            payload = stdout ? JSON.parse(stdout) : null;
          } catch {
            payload = null;
          }
          if (payload?.error) return reject(new ExtractionError(payload.error));
          if (err) {
            const timedOut = (err as NodeJS.ErrnoException & { killed?: boolean }).killed;
            this.logger.warn(`Extractor failed (${timedOut ? 'timeout' : err.message})`);
            return reject(new ExtractionError(timedOut ? 'Reading the document took too long.' : 'Could not read the document.'));
          }
          if (!payload?.text) return reject(new ExtractionError('No readable text found.'));
          resolve({ text: payload.text, pages: payload.pages ?? null });
        },
      );
    });
  }
}
