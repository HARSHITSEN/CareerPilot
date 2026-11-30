import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import type { CandidateProfile, JobFilters, JobPreferencesInfo, SearchPresetInfo } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { CandidateProfileService } from './candidate-profile.service';
import { CandidateProfileUpdateDto, JobPreferencesDto, SearchPresetDto } from './dto/candidate-profile.dto';
import { PreferencesService } from './preferences.service';

@Controller('candidate-profile')
export class CandidateProfileController {
  constructor(private readonly profiles: CandidateProfileService) {}

  @Get()
  get(@CurrentUser() u: AuthContext): Promise<CandidateProfile> {
    return this.profiles.get(u.userId);
  }

  @Put()
  save(@CurrentUser() u: AuthContext, @Body() dto: CandidateProfileUpdateDto): Promise<CandidateProfile> {
    return this.profiles.save(u.userId, dto);
  }

  @Post('onboarding/complete')
  @HttpCode(204)
  async complete(@CurrentUser() u: AuthContext): Promise<void> {
    await this.profiles.completeOnboarding(u.userId);
  }
}

@Controller('preferences')
export class PreferencesController {
  constructor(private readonly prefs: PreferencesService) {}

  @Get()
  get(@CurrentUser() u: AuthContext): Promise<JobPreferencesInfo> {
    return this.prefs.get(u.userId);
  }

  @Put()
  update(@CurrentUser() u: AuthContext, @Body() dto: JobPreferencesDto): Promise<JobPreferencesInfo> {
    return this.prefs.update(u.userId, dto);
  }

  @Get('default-filters')
  filters(@CurrentUser() u: AuthContext): Promise<JobFilters> {
    return this.prefs.defaultFilters(u.userId);
  }
}

@Controller('search-presets')
export class SearchPresetsController {
  constructor(private readonly prefs: PreferencesService) {}

  @Get()
  list(@CurrentUser() u: AuthContext): Promise<SearchPresetInfo[]> {
    return this.prefs.listPresets(u.userId);
  }

  @Post()
  create(@CurrentUser() u: AuthContext, @Body() dto: SearchPresetDto): Promise<SearchPresetInfo> {
    return this.prefs.createPreset(u.userId, dto);
  }

  @Post('suggested')
  suggested(@CurrentUser() u: AuthContext): Promise<SearchPresetInfo[]> {
    return this.prefs.addSuggestedPresets(u.userId);
  }

  @Put(':id')
  update(@CurrentUser() u: AuthContext, @Param('id') id: string, @Body() dto: SearchPresetDto): Promise<SearchPresetInfo> {
    return this.prefs.updatePreset(u.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthContext, @Param('id') id: string): Promise<void> {
    await this.prefs.deletePreset(u.userId, id);
  }
}
