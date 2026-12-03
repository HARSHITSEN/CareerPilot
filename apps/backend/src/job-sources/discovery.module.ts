import { Module } from '@nestjs/common';
import { DiscoveryController } from './discovery.controller';
import { AdzunaKeyService } from './adzuna-key.service';
import { DiscoveryService } from './discovery.service';

@Module({
  controllers: [DiscoveryController],
  providers: [DiscoveryService, AdzunaKeyService],
  exports: [DiscoveryService],
})
export class DiscoveryModule {}
