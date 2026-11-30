import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ParsedResume, ResumeDetail, ResumeInfo } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { AppConfigService } from '../config/app-config.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { DocumentExtractorService, ExtractionError } from './document-extractor.service';
import { validateResumeUpload } from './file-validation';
import { parseResume } from './parser/resume-parser';
import { CandidateProfileService } from '../profiles/candidate-profile.service';
import { AutofillMode, buildAutofillUpdate } from '../profiles/autofill';
import type { CandidateProfileUpdateDto } from '../profiles/dto/candidate-profile.dto';

const MAX_RESUMES_PER_USER = 20;

type ResumeRow = Prisma.ResumeGetPayload<object>;

@Injectable()
export class ResumesService {
  private readonly logger = new Logger(ResumesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly extractor: DocumentExtractorService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
    private readonly profiles: CandidateProfileService,
  ) {}

  async list(userId: string): Promise<ResumeInfo[]> {
    const rows = await this.prisma.resume.findMany({ where: { userId, deletedAt: null }, orderBy: [{ isMaster: 'desc' }, { createdAt: 'desc' }] });
    return rows.map(toInfo);
  }

  async get(userId: string, id: string): Promise<ResumeDetail> {
    const r = await this.find(userId, id);
    return { ...toInfo(r), parsed: (r.parsedData as unknown as ParsedResume | null) ?? null, textPreview: r.rawText ? r.rawText.slice(0, 4000) : null };
  }

  async upload(userId: string, file: { originalname: string; buffer: Buffer } | undefined, consent: boolean, autofill: AutofillMode | null = null): Promise<ResumeDetail> {
    if (!file) throw new BadRequestException('Choose a PDF or DOCX file to upload.');
    if (!consent) throw new BadRequestException('Consent to process your resume locally is required.');
    const v = validateResumeUpload(file.originalname, file.buffer);
    if ('error' in v) {
      await this.audit.record({ userId, action: 'resume.upload', source: 'USER', result: 'BLOCKED', errorDetails: v.error });
      throw new BadRequestException(v.error);
    }
    const count = await this.prisma.resume.count({ where: { userId, deletedAt: null } });
    if (count >= MAX_RESUMES_PER_USER) throw new BadRequestException(`You can keep up to ${MAX_RESUMES_PER_USER} resumes. Delete an old one first.`);

    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const dup = await this.prisma.resume.findFirst({ where: { userId, sha256, deletedAt: null }, select: { id: true } });
    if (dup) throw new ConflictException('This exact file is already uploaded.');

    await this.prisma.userConsent.upsert({
      where: { userId_type: { userId, type: 'RESUME_PROCESSING' } },
      create: { userId, type: 'RESUME_PROCESSING', granted: true, grantedAt: new Date(), scope: 'Local parsing of uploaded resumes' },
      update: { granted: true, grantedAt: new Date(), revokedAt: null },
    });

    // Stored under a random name inside the user's own folder - the original name is never a path.
    const id = randomUUID();
    const relPath = path.join('resumes', userId, `${id}${v.extension}`);
    const absPath = this.absolute(relPath);
    await mkdir(path.dirname(absPath), { recursive: true });
    await writeFile(absPath, file.buffer, { flag: 'wx' });

    const hasMaster = (await this.prisma.resume.count({ where: { userId, isMaster: true, deletedAt: null } })) > 0;
    let row: ResumeRow;
    try {
      row = await this.prisma.resume.create({
        data: { userId, fileName: v.safeName, storagePath: relPath, mimeType: v.mimeType, sizeBytes: file.buffer.length, sha256, isMaster: !hasMaster },
      });
    } catch (e) {
      await rm(absPath, { force: true });
      throw e;
    }
    await this.audit.record({ userId, action: 'resume.upload', source: 'USER', result: 'SUCCESS', metadata: { resumeId: row.id, sizeBytes: row.sizeBytes, kind: v.kind } });
    await this.parse(userId, row);
    const detail = await this.get(userId, row.id);
    if (autofill && detail.parseStatus === 'PARSED') {
      await this.autofill(userId, row.id, autofill);
      return { ...detail, autofilled: true };
    }
    return detail;
  }

  /** Fills the candidate profile directly from a parsed resume (see buildAutofillUpdate). */
  async autofill(userId: string, id: string, mode: AutofillMode): Promise<void> {
    const r = await this.find(userId, id);
    const parsed = r.parsedData as unknown as ParsedResume | null;
    if (r.parseStatus !== 'PARSED' || !parsed) throw new BadRequestException('This resume has not been parsed successfully.');
    const saved = await this.profiles.get(userId);
    const update = buildAutofillUpdate(parsed, saved, mode);
    await this.profiles.save(userId, { ...update, sourceResumeId: id } as CandidateProfileUpdateDto);
    await this.audit.record({ userId, action: 'profile.autofilled_from_resume', source: 'USER', result: 'SUCCESS', metadata: { resumeId: id, mode, sections: Object.keys(update) } });
  }

  /** Auto-fill from the master resume (used by the profile page). */
  async autofillFromMaster(userId: string, mode: AutofillMode): Promise<void> {
    const master = await this.prisma.resume.findFirst({ where: { userId, isMaster: true, deletedAt: null } });
    if (!master) throw new BadRequestException('Upload a resume first.');
    await this.autofill(userId, master.id, mode);
  }

  async reparse(userId: string, id: string): Promise<ResumeDetail> {
    const r = await this.find(userId, id);
    await this.parse(userId, r);
    return this.get(userId, id);
  }

  async setMaster(userId: string, id: string): Promise<ResumeInfo[]> {
    await this.find(userId, id);
    await this.prisma.$transaction([
      this.prisma.resume.updateMany({ where: { userId, isMaster: true }, data: { isMaster: false } }),
      this.prisma.resume.update({ where: { id }, data: { isMaster: true } }),
    ]);
    await this.audit.record({ userId, action: 'resume.set_master', source: 'USER', result: 'SUCCESS', metadata: { resumeId: id } });
    return this.list(userId);
  }

  /** Permanently removes the file and its record (resumes are personal data). */
  async remove(userId: string, id: string): Promise<ResumeInfo[]> {
    const r = await this.find(userId, id);
    await this.prisma.resume.delete({ where: { id } });
    await rm(this.absolute(r.storagePath), { force: true });
    if (r.isMaster) {
      const next = await this.prisma.resume.findFirst({ where: { userId, deletedAt: null }, orderBy: { createdAt: 'desc' } });
      if (next) await this.prisma.resume.update({ where: { id: next.id }, data: { isMaster: true } });
    }
    await this.audit.record({ userId, action: 'resume.deleted', source: 'USER', result: 'SUCCESS', metadata: { resumeId: id } });
    return this.list(userId);
  }

  async file(userId: string, id: string): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
    const r = await this.find(userId, id);
    try {
      return { buffer: await readFile(this.absolute(r.storagePath)), fileName: r.fileName, mimeType: r.mimeType };
    } catch {
      throw new NotFoundException('The stored file is missing. Upload it again.');
    }
  }

  private async parse(userId: string, r: ResumeRow): Promise<void> {
    const kind = r.mimeType === 'application/pdf' ? 'pdf' : 'docx';
    try {
      const { text } = await this.extractor.extract(this.absolute(r.storagePath), kind);
      const parsed = parseResume(text);
      await this.prisma.resume.update({
        where: { id: r.id },
        data: { parseStatus: 'PARSED', parseError: null, parsedAt: new Date(), rawText: text, parsedData: parsed as unknown as Prisma.InputJsonValue },
      });
      await this.audit.record({ userId, action: 'resume.parsed', source: 'SYSTEM', result: 'SUCCESS', metadata: { resumeId: r.id, sections: parsed.sectionsFound, warnings: parsed.warnings.length } });
      await this.notifications.create({ userId, type: 'resume', severity: 'SUCCESS', title: 'Resume parsed', body: `"${r.fileName}" was read. Review the extracted details before saving them to your profile.`, link: `/resume/${r.id}/review` });
    } catch (e) {
      const message = e instanceof ExtractionError ? e.message : 'Unexpected error while reading the document.';
      if (!(e instanceof ExtractionError)) this.logger.error(`Parse failed for resume ${r.id}`, e instanceof Error ? e.stack : String(e));
      await this.prisma.resume.update({ where: { id: r.id }, data: { parseStatus: 'FAILED', parseError: message, parsedAt: new Date() } });
      await this.audit.record({ userId, action: 'resume.parsed', source: 'SYSTEM', result: 'FAILURE', errorDetails: message, metadata: { resumeId: r.id } });
    }
  }

  private async find(userId: string, id: string): Promise<ResumeRow> {
    const r = await this.prisma.resume.findFirst({ where: { id, userId, deletedAt: null } });
    if (!r) throw new NotFoundException('Resume not found');
    return r;
  }

  private absolute(rel: string): string {
    const root = path.resolve(this.config.storageRoot);
    const abs = path.resolve(root, rel);
    if (!abs.startsWith(root + path.sep)) throw new BadRequestException('Invalid storage path');
    return abs;
  }
}

function toInfo(r: ResumeRow): ResumeInfo {
  return {
    id: r.id,
    fileName: r.fileName,
    mimeType: r.mimeType,
    sizeBytes: r.sizeBytes,
    isMaster: r.isMaster,
    parseStatus: r.parseStatus,
    parseError: r.parseError,
    parsedAt: r.parsedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}
