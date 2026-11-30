import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module';
import { ResumeOptimizerController } from './resume-optimizer.controller';
import { ResumeOptimizerService } from './resume-optimizer.service';

@Module({
  imports: [ProfilesModule],
  controllers: [ResumeOptimizerController],
  providers: [ResumeOptimizerService],
  exports: [ResumeOptimizerService],
})
export class ResumeOptimizerModule {}
