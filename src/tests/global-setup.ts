import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { TEST_DB_FILE, TEST_DB_URL } from "./test-db-url";

// Crea una base SQLite efímera aplicando las migraciones reales del proyecto.
export default function setup() {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(TEST_DB_FILE + suffix, { force: true });
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    stdio: "ignore",
  });
}
