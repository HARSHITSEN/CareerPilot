import { Global, Module } from '@nestjs/common';
import { CompanyService } from './company.service';
import { IntelligenceController } from './intelligence.controller';
import { SalaryService } from './salary.service';
import { VerificationService } from './verification.service';

@Global()
@Module({
  controllers: [IntelligenceController],
  providers: [VerificationService, CompanyService, SalaryService],
  exports: [VerificationService, CompanyService, SalaryService],
})
export class IntelligenceModule {}
