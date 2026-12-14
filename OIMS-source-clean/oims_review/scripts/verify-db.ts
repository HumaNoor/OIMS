import "dotenv/config";
import { sql } from "drizzle-orm";
import { checkDatabaseConnection, getDb } from "../src/db/index.js";

async function main() {
  const status = await checkDatabaseConnection();
  console.log("Database connectivity:", status);
  if (!status.ok) {
    process.exit(1);
  }

  const db = getDb();
  const tables = [
    "roles",
    "users",
    "categories",
    "suppliers",
    "products",
    "inventory",
    "customers",
    "orders",
    "order_details",
    "stock_movements",
    "notifications",
    "activity_logs",
    "chat_conversations",
    "chat_messages",
    "system_settings",
    "rate_limits",
  ];

  for (const table of tables) {
    const res = await db.execute(
      sql.raw(`SELECT count(*)::int AS count FROM "${table}"`)
    );
    const count = (res.rows[0] as { count: number } | undefined)?.count ?? 0;
    console.log(`  - ${table}: ${count} row(s)`);
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
