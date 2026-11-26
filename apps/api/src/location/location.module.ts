import { Module, Global } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { LocationIqService } from './locationiq.service';
import { LocationController } from './location.controller';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [LocationController],
  providers: [LocationIqService],
  exports: [LocationIqService],
})
export class LocationModule {}

