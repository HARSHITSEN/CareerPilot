import { Module } from '@nestjs/common';
import { CareerController } from './career.controller';
import { CareerService } from './career.service';
import { InsightsService } from './insights.service';

@Module({
  controllers: [CareerController],
  providers: [CareerService, InsightsService],
})
export class CareerModule {}
