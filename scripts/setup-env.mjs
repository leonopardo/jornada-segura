#!/usr/bin/env node
// Crea un .env local a partir de .env.example con secretos aleatorios y una contraseña
// de supervisor generada. No sobrescribe un .env existente.
// Uso: npm run setup
import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { hashPassword } from "./password-hash.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const envPath = path.join(ROOT, ".env");

if (existsSync(envPath)) {
  console.log("Ya existe .env; no se modificó. Bórralo manualmente si quieres regenerarlo.");
  process.exit(0);
}

const password = randomBytes(12).toString("base64url");
const values = {
  SESSION_SECRET: randomBytes(32).toString("base64url"),
  DATA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  SUPERVISOR_PASSWORD_HASH: hashPassword(password),
};

let text = readFileSync(path.join(ROOT, ".env.example"), "utf8");
for (const [k, v] of Object.entries(values)) {
  text = text.replace(new RegExp(`^${k}=.*$`, "m"), `${k}="${v}"`);
}
writeFileSync(envPath, text, { mode: 0o600 });
chmodSync(envPath, 0o600);
mkdirSync(path.join(ROOT, "data", "evidence"), { recursive: true });

console.log("✔ .env creado con permisos 600.");
console.log("\nContraseña de supervisor generada (guárdala en tu gestor de contraseñas, no se vuelve a mostrar):");
console.log(`\n    ${password}\n`);
console.log("Siguiente paso: edita .env y agrega PEY_API_KEY, PEY_WEBHOOK_SECRET y DEFAULT_PAYER_PHONE.");
