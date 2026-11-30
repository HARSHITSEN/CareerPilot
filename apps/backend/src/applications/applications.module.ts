import { Module } from '@nestjs/common';
import { DiscoveryModule } from '../job-sources/discovery.module';
import { ProfilesModule } from '../profiles/profiles.module';
import { ResumeOptimizerModule } from '../resume-optimizer/resume-optimizer.module';
import { ApplicationsController, PipelineController, RecruitersController } from './applications.controller';
import { ApplicationsService } from './applications.service';
import { PipelineService } from './pipeline.service';
import { QueueService } from './queue.service';
import { RecruitersService } from './recruiters.service';

@Module({
  imports: [DiscoveryModule, ProfilesModule, ResumeOptimizerModule],
  controllers: [ApplicationsController, RecruitersController, PipelineController],
  providers: [QueueService, PipelineService, ApplicationsService, RecruitersService],
  exports: [QueueService, PipelineService, ApplicationsService],
})
export class ApplicationsModule {}
