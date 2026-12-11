import { Injectable, Logger, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ClinicalEventBusService } from './clinical-event-bus.service';

export interface OutboxEnqueueInput {
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  facilityId?: string | null;
  payload: Record<string, any>;
}

@Injectable()
export class TransactionalOutboxService {
  private readonly logger = new Logger(TransactionalOutboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly eventBus?: ClinicalEventBusService,
  ) {}

  /**
   * Enqueues a domain event inside an active database transaction (or standalone),
   * then emits to the in-process event bus once persisted.
   */
  async enqueue(input: OutboxEnqueueInput, txClient?: any): Promise<string> {
    const id = crypto.randomUUID();
    const executor = txClient || this.prisma;

    try {
      if (typeof executor?.$executeRawUnsafe === 'function') {
        await executor.$executeRawUnsafe(
          'INSERT INTO "domain_outbox_events" ("id", "aggregate_type", "aggregate_id", "event_type", "facility_id", "payload", "status", "attempts", "created_at") VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, 0, NOW())',
          id,
          input.aggregateType,
          input.aggregateId,
          input.eventType,
          input.facilityId || null,
          JSON.stringify(input.payload),
          'PENDING',
        );
      }
    } catch (err: any) {
      this.logger.warn(`[OUTBOX] Persistent outbox write skipped (${err?.message || err}); falling back to bus.`);
    }

    if (this.eventBus) {
      this.eventBus.emit(input.eventType, {
        ...input.payload,
        outboxEventId: id,
      });
    }

    return id;
  }

  async markProcessed(id: string): Promise<void> {
    if (typeof (this.prisma as any)?.$executeRawUnsafe === 'function') {
      await (this.prisma as any)
        .$executeRawUnsafe(
          'UPDATE "domain_outbox_events" SET "status" = $1, "processed_at" = NOW() WHERE "id" = $2',
          'PROCESSED',
          id,
        )
        .catch(() => null);
    }
  }
}
