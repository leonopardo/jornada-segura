// Variables de entorno de prueba (valores efímeros, nunca reales).
import { randomBytes } from "node:crypto";
import { TEST_DB_URL } from "./test-db-url";

Object.assign(process.env, {
  DATABASE_URL: TEST_DB_URL,
  EVIDENCE_DIR: "/tmp/jornada-segura-test-evidence",
  PEY_API_KEY: "test-api-key-not-real", // scan-secrets-ignore (valor ficticio)
  PEY_MODE: "live",
  SESSION_SECRET: randomBytes(32).toString("base64url"),
  DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  SUPERVISOR_PASSWORD_HASH: "scrypt:16384:8:1:c2FsdA:aGFzaA", // scan-secrets-ignore (hash ficticio de prueba)
  ENABLE_DEMO_SIMULATOR: "true",
});
