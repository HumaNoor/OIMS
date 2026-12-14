import type { AppDatabase } from "../../../src/db/index.js";
import { activityLogs, notifications } from "../../../src/db/schema/index.js";

type DbOrTx = Pick<AppDatabase, "insert">;

export async function recordActivity(
  db: DbOrTx,
  params: {
    userId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: Record<string, unknown> | null;
    ipAddress?: string | null;
  }
): Promise<void> {
  await db.insert(activityLogs).values({
    userId: params.userId ?? null,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId ?? null,
    details: params.details ?? null,
    ipAddress: params.ipAddress ?? null,
  });
}

export async function createNotification(
  db: DbOrTx,
  params: {
    userId?: string | null;
    type: "LOW_STOCK" | "ORDER_CREATED" | "ORDER_STATUS" | "SYSTEM";
    severity?: "info" | "warning" | "critical" | "success";
    title: string;
    message: string;
    referenceType?: string | null;
    referenceId?: string | null;
  }
): Promise<void> {
  await db.insert(notifications).values({
    userId: params.userId ?? null,
    type: params.type,
    severity: params.severity ?? "info",
    title: params.title,
    message: params.message,
    referenceType: params.referenceType ?? null,
    referenceId: params.referenceId ?? null,
  });
}
