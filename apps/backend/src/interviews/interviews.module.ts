import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { InterviewsController } from './interviews.controller';
import { InterviewsService } from './interviews.service';
import { PrepService } from './prep.service';

@Module({
  imports: [EmailModule],
  controllers: [InterviewsController],
  providers: [InterviewsService, PrepService],
})
export class InterviewsModule {}
