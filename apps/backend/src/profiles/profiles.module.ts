import { Module } from '@nestjs/common';
import { CandidateProfileService } from './candidate-profile.service';
import { PreferencesService } from './preferences.service';
import { CandidateProfileController, PreferencesController, SearchPresetsController } from './profiles.controller';

@Module({
  controllers: [CandidateProfileController, PreferencesController, SearchPresetsController],
  providers: [CandidateProfileService, PreferencesService],
  exports: [CandidateProfileService, PreferencesService],
})
export class ProfilesModule {}
