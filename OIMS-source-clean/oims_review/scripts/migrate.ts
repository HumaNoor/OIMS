import "dotenv/config";
import path from "node:path";
import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Error: DATABASE_URL is not set in environment.");
    process.exit(1);
  }

  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  console.log(`Running Drizzle migrations from ${migrationsFolder}...`);

  if (url.includes("neon.tech") || url.includes("neon-")) {
    if (typeof globalThis.WebSocket !== "undefined") {
      neonConfig.webSocketConstructor = globalThis.WebSocket;
    }
    const pool = new NeonPool({ connectionString: url });
    const db = drizzleNeon(pool);
    await migrateNeon(db, { migrationsFolder });
    await pool.end();
  } else {
    const pool = new pg.Pool({ connectionString: url });
    const db = drizzlePg(pool);
    await migratePg(db, { migrationsFolder });
    await pool.end();
  }

  console.log("Database migrations applied successfully.");
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
