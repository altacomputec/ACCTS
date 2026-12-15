import type Database from 'better-sqlite3';
import { createId } from '../security/crypto';

export interface AuditInput {
  actorUserId?: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export function recordAuditEvent(db: Database.Database, input: AuditInput): string {
  const id = createId('aud');
  db.prepare(
    `INSERT INTO audit_events (
      id, actor_user_id, actor_email, actor_role, action, resource_type, resource_id, details_json, ip_address
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.actorUserId ?? null,
    input.actorEmail,
    input.actorRole,
    input.action,
    input.resourceType,
    input.resourceId,
    JSON.stringify(input.details ?? {}),
    input.ipAddress ?? '127.0.0.1'
  );
  return id;
}

export function createNotification(
  db: Database.Database,
  params: {
    customerId?: string | null;
    alertType: string;
    severity: 'info' | 'warning' | 'critical';
    title: string;
    message: string;
    channel?: string;
  }
): string {
  const id = createId('ntf');
  db.prepare(
    `INSERT INTO notifications (id, customer_id, alert_type, severity, title, message, channel, is_read)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    id,
    params.customerId ?? null,
    params.alertType,
    params.severity,
    params.title,
    params.message,
    params.channel ?? 'in_app'
  );
  return id;
}
