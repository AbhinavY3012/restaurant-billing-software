import type { Queryable } from '../db/pool';

export async function logAudit(
  client: Queryable,
  params: {
    businessId: string;
    userId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.businessId,
      params.userId || null,
      params.action,
      params.entityType,
      params.entityId || null,
      params.metadata ? JSON.stringify(params.metadata) : null,
    ]
  );
}
