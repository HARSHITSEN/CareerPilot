import { Module } from '@nestjs/common';
import { ApplicationsModule } from '../applications/applications.module';
import { EmailController, EmailScheduler } from './email.controller';
import { EmailService } from './email.service';
import { GmailConnectionService } from './gmail-connection.service';

@Module({
  imports: [ApplicationsModule],
  controllers: [EmailController],
  providers: [GmailConnectionService, EmailService, EmailScheduler],
  exports: [GmailConnectionService, EmailService],
})
export class EmailModule {}
