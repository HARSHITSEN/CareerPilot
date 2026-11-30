import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import type { AutomationExecutionInfo, AutomationStatus } from '@careerpilot/shared-types';
import { AuthContext, CurrentUser } from '../common/decorators/current-user.decorator';
import { AutomationService } from './automation.service';
import { ClearEmergencyDto, UpdateAutomationSettingsDto } from './dto/automation-settings.dto';

@Controller('automation')
export class AutomationController {
  constructor(private readonly automation: AutomationService) {}

  @Get('status')
  status(@CurrentUser() u: AuthContext): Promise<AutomationStatus> {
    return this.automation.status(u.userId);
  }

  @Put('settings')
  settings(@CurrentUser() u: AuthContext, @Body() dto: UpdateAutomationSettingsDto): Promise<AutomationStatus> {
    return this.automation.updateSettings(u.userId, dto);
  }

  @Get('executions')
  executions(@CurrentUser() u: AuthContext): Promise<AutomationExecutionInfo[]> {
    return this.automation.executions(u.userId);
  }

  @Post('start')
  @HttpCode(200)
  start(@CurrentUser() u: AuthContext) {
    return this.automation.command(u.userId, 'start');
  }

  @Post('pause')
  @HttpCode(200)
  pause(@CurrentUser() u: AuthContext) {
    return this.automation.command(u.userId, 'pause');
  }

  @Post('resume')
  @HttpCode(200)
  resume(@CurrentUser() u: AuthContext) {
    return this.automation.command(u.userId, 'resume');
  }

  @Post('stop')
  @HttpCode(200)
  stop(@CurrentUser() u: AuthContext) {
    return this.automation.command(u.userId, 'stop');
  }

  @Post('emergency-stop')
  @HttpCode(200)
  emergencyStop(@CurrentUser() u: AuthContext) {
    return this.automation.command(u.userId, 'emergency_stop');
  }

  @Post('emergency-stop/clear')
  @HttpCode(200)
  clearEmergency(@CurrentUser() u: AuthContext, @Body() _dto: ClearEmergencyDto) {
    return this.automation.command(u.userId, 'clear_emergency');
  }
}
