import type { DocumentKind } from './document-extractor.service';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

const PDF_MAGIC = Buffer.from('%PDF-');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export interface ValidatedUpload {
  kind: DocumentKind;
  mimeType: string;
  extension: '.pdf' | '.docx';
  safeName: string;
}

/**
 * Validates by content (magic bytes), not by the client-supplied MIME type.
 * Legacy .doc, images, executables and archives are rejected.
 */
export function validateResumeUpload(originalName: string, buffer: Buffer): ValidatedUpload | { error: string } {
  if (!buffer.length) return { error: 'The file is empty.' };
  if (buffer.length > MAX_RESUME_BYTES) return { error: 'The file is larger than 5 MB.' };

  const ext = (originalName.match(/\.[A-Za-z0-9]+$/)?.[0] ?? '').toLowerCase();
  const isPdf = buffer.subarray(0, 1024).includes(PDF_MAGIC);
  const isZip = buffer.subarray(0, 4).equals(ZIP_MAGIC);

  if (ext === '.pdf' && isPdf) return { kind: 'pdf', mimeType: 'application/pdf', extension: '.pdf', safeName: sanitiseName(originalName) };
  if (ext === '.docx' && isZip && buffer.includes(Buffer.from('word/'))) {
    return { kind: 'docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', extension: '.docx', safeName: sanitiseName(originalName) };
  }
  if (ext === '.doc') return { error: 'Legacy .doc files are not supported. Save it as .docx or PDF.' };
  if (ext === '.pdf' || ext === '.docx') return { error: 'The file content does not match its extension.' };
  return { error: 'Only PDF and DOCX resumes are supported.' };
}

/** Display name only - never used as a filesystem path. */
export function sanitiseName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'resume';
  return base.replace(/[^\w.\- ()]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'resume';
}
