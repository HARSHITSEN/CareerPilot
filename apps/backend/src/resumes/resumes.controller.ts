import { Body, Controller, Delete, Get, HttpCode, Param, Post, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { ResumeDetail, ResumeInfo } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { MAX_RESUME_BYTES } from './file-validation';
import { ResumesService } from './resumes.service';
import { IsIn, IsOptional } from 'class-validator';

class UploadBodyDto {
  /** Multipart fields arrive as strings. */
  @IsOptional()
  @IsIn(['true', 'false'])
  consent?: 'true' | 'false';

  /** off | fill-empty | overwrite */
  @IsOptional()
  @IsIn(['off', 'fill-empty', 'overwrite'])
  autofill?: 'off' | 'fill-empty' | 'overwrite';
}

class AutofillDto {
  @IsIn(['fill-empty', 'overwrite'])
  mode!: 'fill-empty' | 'overwrite';
}

@Controller('resumes')
export class ResumesController {
  constructor(private readonly resumes: ResumesService) {}

  @Get()
  list(@CurrentUser() u: AuthContext): Promise<ResumeInfo[]> {
    return this.resumes.list(u.userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_RESUME_BYTES, files: 1, fields: 5 } }))
  upload(@CurrentUser() u: AuthContext, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: UploadBodyDto): Promise<ResumeDetail> {
    return this.resumes.upload(u.userId, file, body.consent === 'true', body.autofill && body.autofill !== 'off' ? body.autofill : null);
  }

  @Post('autofill-from-master')
  @HttpCode(204)
  async autofillMaster(@CurrentUser() u: AuthContext, @Body() dto: AutofillDto): Promise<void> {
    await this.resumes.autofillFromMaster(u.userId, dto.mode);
  }

  @Post(':id/autofill')
  @HttpCode(204)
  async autofill(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: AutofillDto): Promise<void> {
    await this.resumes.autofill(u.userId, id, dto.mode);
  }

  @Get(':id')
  get(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ResumeDetail> {
    return this.resumes.get(u.userId, id);
  }

  @Get(':id/file')
  async file(@CurrentUser() u: AuthContext, @Param('id') id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const f = await this.resumes.file(u.userId, id);
    res.setHeader('Content-Type', f.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${f.fileName.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(f.buffer);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/reparse')
  reparse(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ResumeDetail> {
    return this.resumes.reparse(u.userId, id);
  }

  @Post(':id/master')
  master(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ResumeInfo[]> {
    return this.resumes.setMaster(u.userId, id);
  }

  @Delete(':id')
  remove(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<ResumeInfo[]> {
    return this.resumes.remove(u.userId, id);
  }
}
