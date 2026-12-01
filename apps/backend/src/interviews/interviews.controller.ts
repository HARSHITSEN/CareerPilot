import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Res } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, Equals, IsArray, IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import type { CalendarConnectionInfo, InterviewInfo, InterviewStatus, InterviewTopicInfo, InterviewType, InviteProposalInfo, MockInterviewInfo, PrepPlan, QuestionDifficulty } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { GmailConnectionService } from '../email/gmail-connection.service';
import { PrismaService } from '../prisma/prisma.service';
import { InterviewsService } from './interviews.service';
import { PrepService } from './prep.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const TYPES: InterviewType[] = ['PHONE_SCREEN', 'TECHNICAL', 'CODING', 'SYSTEM_DESIGN', 'HR', 'MANAGERIAL', 'OTHER'];
const DIFFS: QuestionDifficulty[] = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];

class PrepDto {
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) topics?: string[];
  @IsOptional() @IsString() @MaxLength(40) applicationId?: string;
  @IsOptional() @IsIn(DIFFS) difficulty?: QuestionDifficulty;
  @IsOptional() @IsBoolean() useAi?: boolean;
}

class StartMockDto {
  @IsString() @MaxLength(40) topic!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10) count?: number;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsIn(DIFFS) difficulty?: QuestionDifficulty | null;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) role?: string;
}

class AnswerDto {
  @IsString() @MaxLength(40) questionId!: string;
  @IsString() @MaxLength(10000) answerText!: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(36000) timeTakenSec?: number | null;
  @IsOptional() @IsBoolean() useAi?: boolean;
}

class InterviewDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) title?: string;
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) companyName?: string;
  @IsOptional() @IsIn(TYPES) type?: InterviewType;
  @IsOptional() @IsISO8601() scheduledStart?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsISO8601() scheduledEnd?: string | null;
  @IsOptional() @IsString() @MaxLength(64) timezone?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsString() @MaxLength(1000) meetingUrl?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(300) location?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(4000) notes?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) applicationId?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40) sourceEmailId?: string | null;
}

class CreateInterviewDto extends InterviewDto {
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) declare title: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) declare companyName: string;
  @IsISO8601() declare scheduledStart: string;
  @IsString() @MaxLength(64) declare timezone: string;
}

class StatusDto {
  @IsIn(['SCHEDULED', 'COMPLETED', 'CANCELLED', 'RESCHEDULED']) status!: InterviewStatus;
}

class ConfirmDto {
  @Equals(true, { message: 'Confirm adding this event to your Google Calendar.' }) confirm!: boolean;
}

@Controller('interviews')
export class InterviewsController {
  constructor(
    private readonly interviews: InterviewsService,
    private readonly prep: PrepService,
    private readonly google: GmailConnectionService,
    private readonly prisma: PrismaService,
  ) {}

  // ----- preparation -----
  @Get('prep/topics')
  topics(): InterviewTopicInfo[] {
    return this.prep.topics();
  }

  @Post('prep')
  @HttpCode(200)
  prepare(@CurrentUser() u: AuthContext, @Body() dto: PrepDto): Promise<PrepPlan> {
    return this.prep.prep(u.userId, dto);
  }

  // ----- mock interviews -----
  @Get('mock')
  mocks(@CurrentUser() u: AuthContext): Promise<MockInterviewInfo[]> {
    return this.prep.list(u.userId);
  }

  @Post('mock')
  startMock(@CurrentUser() u: AuthContext, @Body() dto: StartMockDto): Promise<MockInterviewInfo> {
    return this.prep.start(u.userId, dto);
  }

  @Get('mock/:id')
  mock(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<MockInterviewInfo> {
    return this.prep.get(u.userId, id);
  }

  @Post('mock/:id/answers')
  @HttpCode(200)
  answer(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: AnswerDto): Promise<MockInterviewInfo> {
    return this.prep.answer(u.userId, id, dto);
  }

  @Post('mock/:id/finish')
  @HttpCode(200)
  finish(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<MockInterviewInfo> {
    return this.prep.finish(u.userId, id);
  }

  @Delete('mock/:id')
  @HttpCode(204)
  deleteMock(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    return this.prep.remove(u.userId, id);
  }

  // ----- calendar connection -----
  @Get('calendar/connection')
  calendar(@CurrentUser() u: AuthContext): Promise<CalendarConnectionInfo> {
    return this.google.calendarInfo(u.userId);
  }

  @Post('calendar/connect')
  @HttpCode(200)
  connect(@CurrentUser() u: AuthContext): Promise<{ url: string }> {
    return this.google.startCalendar(u.userId);
  }

  @Post('calendar/disconnect')
  @HttpCode(200)
  async disconnect(@CurrentUser() u: AuthContext): Promise<CalendarConnectionInfo> {
    await this.google.disconnectCalendar(u.userId);
    return this.google.calendarInfo(u.userId);
  }

  // ----- interviews -----
  @Get()
  list(@CurrentUser() u: AuthContext): Promise<InterviewInfo[]> {
    return this.interviews.list(u.userId);
  }

  @Get('proposals')
  async proposals(@CurrentUser() u: AuthContext): Promise<InviteProposalInfo[]> {
    const tz = (await this.prisma.userProfile.findUnique({ where: { userId: u.userId }, select: { timezone: true } }))?.timezone ?? 'Asia/Kolkata';
    return this.interviews.proposals(u.userId, tz);
  }

  @Post()
  create(@CurrentUser() u: AuthContext, @Body() dto: CreateInterviewDto): Promise<InterviewInfo> {
    return this.interviews.create(u.userId, dto);
  }

  @Get(':id')
  get(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<InterviewInfo> {
    return this.interviews.get(u.userId, id);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: InterviewDto): Promise<InterviewInfo> {
    return this.interviews.update(u.userId, id, dto);
  }

  @Post(':id/status')
  @HttpCode(200)
  status(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: StatusDto): Promise<InterviewInfo> {
    return this.interviews.setStatus(u.userId, id, dto.status);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    return this.interviews.remove(u.userId, id);
  }

  @Get(':id/ics')
  async ics(@CurrentUser() u: AuthContext, @Param('id') id: string, @Res({ passthrough: true }) res: Response): Promise<string> {
    const { body, fileName } = await this.interviews.ics(u.userId, id);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return body;
  }

  @Post(':id/google')
  @HttpCode(200)
  sync(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() _dto: ConfirmDto): Promise<InterviewInfo> {
    return this.interviews.syncToGoogle(u.userId, id);
  }

  @Delete(':id/google')
  unsync(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<InterviewInfo> {
    return this.interviews.removeFromGoogle(u.userId, id);
  }
}
