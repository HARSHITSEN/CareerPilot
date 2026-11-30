import { Body, Controller, Delete, Get, HttpCode, Logger, OnModuleInit, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, Equals, IsArray, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import type { DraftResult, EmailCategory, EmailMessageInfo, EmailSyncResult, EmailTemplateInfo, FollowUpInfo, GmailConnectionInfo } from '@careerpilot/shared-types';
import { QueueService } from '../applications/queue.service';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from './email.service';
import { GmailConnectionService } from './gmail-connection.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const CATEGORIES: EmailCategory[] = ['APPLICATION', 'RECRUITER_REPLY', 'INTERVIEW_INVITE', 'REJECTION', 'OFFER', 'FOLLOW_UP', 'OTHER'];

class ClientDto {
  @Transform(trim) @IsString() @MinLength(20) @MaxLength(200) clientId!: string;
  @Transform(trim) @IsString() @MinLength(10) @MaxLength(200) clientSecret!: string;
}

class ListDto {
  @IsOptional() @IsIn(['INBOUND', 'OUTBOUND']) direction?: 'INBOUND' | 'OUTBOUND';
  @IsOptional() @IsIn(['drafts', 'SENT', 'RECEIVED', 'FAILED']) status?: string;
  @IsOptional() @IsIn(CATEGORIES) category?: EmailCategory;
  @IsOptional() @IsString() @MaxLength(40) applicationId?: string;
}

class DraftDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) applicationId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) templateId?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) to?: string[];
  @IsOptional() @IsString() @MaxLength(300) subject?: string;
  @IsOptional() @IsString() @MaxLength(20000) body?: string;
}

class UpdateDraftDto {
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) to?: string[];
  @IsOptional() @IsString() @MaxLength(300) subject?: string;
  @IsOptional() @IsString() @MaxLength(20000) body?: string;
}

class SendDto {
  /** Explicit approval for this exact email */
  @Equals(true, { message: 'Confirm that you want to send this email.' }) confirm!: boolean;
}

class ReclassifyDto {
  @IsOptional() @IsIn(CATEGORIES) category?: EmailCategory;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) applicationId?: string | null;
}

class TemplateDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @IsOptional() @IsString() @MaxLength(40) purpose?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(300) subject?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(10000) body?: string;
}

class CreateTemplateDto extends TemplateDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) declare name: string;
  @IsString() @MinLength(1) @MaxLength(300) declare subject: string;
  @IsString() @MinLength(1) @MaxLength(10000) declare body: string;
}

@Controller('email')
export class EmailController {
  constructor(
    private readonly gmail: GmailConnectionService,
    private readonly email: EmailService,
  ) {}

  // ----- connection -----
  @Get('connection')
  connection(@CurrentUser() u: AuthContext): Promise<GmailConnectionInfo> {
    return this.gmail.info(u.userId);
  }

  @Put('google-client')
  saveClient(@CurrentUser() u: AuthContext, @Body() dto: ClientDto): Promise<GmailConnectionInfo> {
    return this.gmail.saveClient(u.userId, dto.clientId, dto.clientSecret);
  }

  @Delete('google-client')
  removeClient(@CurrentUser() u: AuthContext): Promise<GmailConnectionInfo> {
    return this.gmail.removeClient(u.userId);
  }

  @Post('oauth/start')
  @HttpCode(200)
  start(@CurrentUser() u: AuthContext): Promise<{ url: string }> {
    return this.gmail.start(u.userId);
  }

  /** Google redirects the browser here. Authenticated by the single-use state, not the session cookie. */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('oauth/callback')
  async callback(@Query('state') state: string | undefined, @Query('code') code: string | undefined, @Query('error') error: string | undefined, @Res() res: Response): Promise<void> {
    const target = await this.gmail.callback({ state: str(state), code: str(code), error: str(error) });
    res.redirect(302, target);
  }

  @Post('disconnect')
  @HttpCode(200)
  disconnect(@CurrentUser() u: AuthContext): Promise<GmailConnectionInfo> {
    return this.gmail.disconnect(u.userId);
  }

  @Post('sync')
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  sync(@CurrentUser() u: AuthContext): Promise<EmailSyncResult> {
    return this.email.sync(u.userId);
  }

  // ----- messages -----
  @Get('messages')
  list(@CurrentUser() u: AuthContext, @Query() q: ListDto): Promise<EmailMessageInfo[]> {
    return this.email.list(u.userId, q);
  }

  @Get('messages/:id')
  get(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<EmailMessageInfo> {
    return this.email.get(u.userId, id);
  }

  @Patch('messages/:id')
  reclassify(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: ReclassifyDto): Promise<EmailMessageInfo> {
    return this.email.reclassify(u.userId, id, dto);
  }

  // ----- drafts -----
  @Post('drafts')
  createDraft(@CurrentUser() u: AuthContext, @Body() dto: DraftDto): Promise<DraftResult> {
    return this.email.createDraft(u.userId, dto);
  }

  @Patch('drafts/:id')
  updateDraft(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: UpdateDraftDto): Promise<EmailMessageInfo> {
    return this.email.updateDraft(u.userId, id, dto);
  }

  @Delete('drafts/:id')
  @HttpCode(204)
  deleteDraft(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    return this.email.deleteDraft(u.userId, id);
  }

  @Post('drafts/:id/send')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  send(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() _dto: SendDto): Promise<EmailMessageInfo> {
    return this.email.send(u.userId, id);
  }

  @Post('drafts/:id/mark-sent')
  @HttpCode(200)
  markSent(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<EmailMessageInfo> {
    return this.email.markSentManually(u.userId, id);
  }

  // ----- templates -----
  @Get('templates')
  templates(@CurrentUser() u: AuthContext): Promise<EmailTemplateInfo[]> {
    return this.email.templates(u.userId);
  }

  @Post('templates')
  createTemplate(@CurrentUser() u: AuthContext, @Body() dto: CreateTemplateDto): Promise<EmailTemplateInfo[]> {
    return this.email.saveTemplate(u.userId, null, dto);
  }

  @Patch('templates/:id')
  updateTemplate(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: TemplateDto): Promise<EmailTemplateInfo[]> {
    return this.email.saveTemplate(u.userId, id, dto);
  }

  @Delete('templates/:id')
  @HttpCode(204)
  deleteTemplate(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    return this.email.deleteTemplate(u.userId, id);
  }

  // ----- follow-ups -----
  @Get('follow-ups')
  followUps(@CurrentUser() u: AuthContext): Promise<FollowUpInfo[]> {
    return this.email.followUps(u.userId);
  }

  @Post('follow-ups/generate')
  @HttpCode(200)
  generate(@CurrentUser() u: AuthContext): Promise<{ created: number }> {
    return this.email.generateFollowUps(u.userId);
  }

  @Post('follow-ups/:id/skip')
  @HttpCode(200)
  skip(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<FollowUpInfo[]> {
    return this.email.skipFollowUp(u.userId, id);
  }
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v.slice(0, 2000) : undefined;
}

/**
 * Background email work for users whose automation is running (at most hourly):
 * read-only Gmail sync every 3 hours and follow-up drafts. Nothing is ever sent automatically.
 */
@Injectable()
export class EmailScheduler implements OnModuleInit {
  private readonly logger = new Logger(EmailScheduler.name);
  private lastRun = 0;

  constructor(
    private readonly queue: QueueService,
    private readonly prisma: PrismaService,
    private readonly gmail: GmailConnectionService,
    private readonly email: EmailService,
  ) {}

  onModuleInit(): void {
    this.queue.onTick(() => this.run());
  }

  async run(force = false): Promise<void> {
    if (!force && Date.now() - this.lastRun < 3_600_000) return;
    this.lastRun = Date.now();
    const running = await this.prisma.automationConfig.findMany({ where: { state: 'RUNNING' }, select: { userId: true } });
    const connected = new Set(await this.gmail.connectedUserIds());
    for (const { userId } of running) {
      try {
        if (connected.has(userId)) {
          const info = await this.gmail.info(userId);
          if (!info.lastSyncAt || Date.now() - new Date(info.lastSyncAt).getTime() > 3 * 3_600_000) await this.email.sync(userId, { trigger: 'AUTOMATION' });
        }
        await this.email.generateFollowUps(userId);
      } catch (e) {
        this.logger.warn(`Email automation for ${userId} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
}
