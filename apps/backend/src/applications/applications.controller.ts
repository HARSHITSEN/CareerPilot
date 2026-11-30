import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res, StreamableFile } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDateString, IsEmail, IsIn, IsOptional, IsString, IsUrl, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import { APPLICATION_STAGES, ApplicationDetail, ApplicationListItem, ApplicationStage, PipelineTaskInfo, RecruiterInfo } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { ApplicationsService } from './applications.service';
import { PipelineService } from './pipeline.service';
import { RecruitersService } from './recruiters.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MANUAL_STAGES = APPLICATION_STAGES.filter((s) => s !== 'AWAITING_APPROVAL');

class JobRefDto {
  @IsString() @MinLength(1) @MaxLength(40) jobId!: string;
}

class TrackDto extends JobRefDto {
  @IsOptional() @IsIn(MANUAL_STAGES) stage?: ApplicationStage;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string;
}

class StageDto {
  @IsIn(MANUAL_STAGES) stage!: ApplicationStage;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}

class RejectDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) reason?: string;
}

class UpdateApplicationDto {
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(4000) notes?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsDateString() followUpAt?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) recruiterId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }) @MaxLength(2000) applicationUrl?: string | null;
}

class ListQueryDto {
  @IsOptional() @IsIn(APPLICATION_STAGES) stage?: ApplicationStage;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) q?: string;
}

class RecruiterDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) name?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(120) title?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsEmail() @MaxLength(200) email?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(40) phone?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }) @MaxLength(500) profileUrl?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(120) companyName?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(80) source?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Transform(trim) @IsString() @MaxLength(2000) notes?: string | null;
}

class CreateRecruiterDto extends RecruiterDto {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(120) declare name: string;
}

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly apps: ApplicationsService) {}

  @Get()
  list(@CurrentUser() u: AuthContext, @Query() q: ListQueryDto): Promise<ApplicationListItem[]> {
    return this.apps.list(u.userId, { stage: q.stage, search: q.q });
  }

  @Get('export.csv')
  async exportCsv(@CurrentUser() u: AuthContext, @Res({ passthrough: true }) res: Response): Promise<string> {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="applications-${new Date().toISOString().slice(0, 10)}.csv"`);
    return this.apps.exportCsv(u.userId);
  }

  /** Prepare tailored resume + cover letter for a job (user-initiated). */
  @Post('prepare')
  prepare(@CurrentUser() u: AuthContext, @Body() dto: JobRefDto): Promise<ApplicationDetail> {
    return this.apps.prepare(u.userId, dto.jobId, { createdBy: 'USER' });
  }

  /** Track an application made elsewhere. */
  @Post()
  track(@CurrentUser() u: AuthContext, @Body() dto: TrackDto): Promise<ApplicationDetail> {
    return this.apps.track(u.userId, dto.jobId, dto.stage, dto.notes);
  }

  @Get(':id')
  detail(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ApplicationDetail> {
    return this.apps.detail(u.userId, id);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: UpdateApplicationDto): Promise<ApplicationDetail> {
    return this.apps.update(u.userId, id, dto);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ApplicationDetail> {
    return this.apps.approve(u.userId, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: RejectDto): Promise<ApplicationDetail> {
    return this.apps.reject(u.userId, id, dto.reason);
  }

  @Post(':id/applied')
  @HttpCode(200)
  applied(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ApplicationDetail> {
    return this.apps.markApplied(u.userId, id);
  }

  @Post(':id/stage')
  @HttpCode(200)
  stage(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: StageDto): Promise<ApplicationDetail> {
    return this.apps.setStage(u.userId, id, dto.stage, dto.note);
  }

  @Get(':id/documents/:docId/docx')
  async docx(@CurrentUser() u: AuthContext, @Param('id') id: string, @Param('docId') docId: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const { buffer, fileName } = await this.apps.documentDocx(u.userId, id, docId);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return new StreamableFile(buffer, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    return this.apps.remove(u.userId, id);
  }
}

@Controller('recruiters')
export class RecruitersController {
  constructor(private readonly recruiters: RecruitersService) {}

  @Get()
  list(@CurrentUser() u: AuthContext): Promise<RecruiterInfo[]> {
    return this.recruiters.list(u.userId);
  }

  @Post()
  create(@CurrentUser() u: AuthContext, @Body() dto: CreateRecruiterDto): Promise<RecruiterInfo> {
    return this.recruiters.create(u.userId, dto);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: RecruiterDto): Promise<RecruiterInfo> {
    return this.recruiters.update(u.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    return this.recruiters.remove(u.userId, id);
  }
}

@Controller('automation')
export class PipelineController {
  constructor(private readonly pipeline: PipelineService) {}

  @Get('tasks')
  tasks(@CurrentUser() u: AuthContext): Promise<PipelineTaskInfo[]> {
    return this.pipeline.tasks(u.userId);
  }

  @Post('run-now')
  @HttpCode(202)
  runNow(@CurrentUser() u: AuthContext): Promise<PipelineTaskInfo> {
    return this.pipeline.runNow(u.userId);
  }
}
