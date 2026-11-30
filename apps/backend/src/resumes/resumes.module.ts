import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module';
import { DocumentExtractorService } from './document-extractor.service';
import { ResumesController } from './resumes.controller';
import { ResumesService } from './resumes.service';

@Module({
  imports: [ProfilesModule],
  controllers: [ResumesController],
  providers: [ResumesService, DocumentExtractorService],
  exports: [ResumesService],
})
export class ResumesModule {}
