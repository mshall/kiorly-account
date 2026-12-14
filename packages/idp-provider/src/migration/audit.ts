/**
 * Migration audit trail (IDP-08).
 * Append-only in-memory log for fixture tests and rehearsal jobs.
 */
import type { MigrationAuditEvent } from './types.js';

export class MigrationAuditLog {
  private seq = 0;
  private readonly events: MigrationAuditEvent[] = [];

  append(
    jobId: string,
    type: MigrationAuditEvent['type'],
    detail: MigrationAuditEvent['detail'] = {},
    canonicalSub?: string,
    at = new Date(),
  ): MigrationAuditEvent {
    const event: MigrationAuditEvent = {
      seq: ++this.seq,
      at: at.toISOString(),
      jobId,
      type,
      canonicalSub,
      detail: { ...detail },
    };
    this.events.push(event);
    return { ...event, detail: { ...event.detail } };
  }

  list(jobId?: string): MigrationAuditEvent[] {
    const rows = jobId ? this.events.filter((e) => e.jobId === jobId) : this.events;
    return rows.map((e) => ({ ...e, detail: { ...e.detail } }));
  }

  count(jobId?: string): number {
    return jobId ? this.events.filter((e) => e.jobId === jobId).length : this.events.length;
  }
}
