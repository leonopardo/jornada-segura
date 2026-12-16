#!/usr/bin/env node
// Escáner de secretos sin dependencias. Corre en pre-commit y en CI además de gitleaks.
// Uso: node scripts/scan-secrets.mjs [--staged]
//   --staged  revisa solo los archivos en el índice de git (pre-commit)
//   sin flag  revisa todos los archivos versionables del proyecto
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const staged = process.argv.includes("--staged");

const IGNORE_DIRS = new Set(["node_modules", ".next", ".git", "data", "storage", "coverage"]);
const IGNORE_FILES = new Set(["package-lock.json"]);
// Archivos donde aparecen CLABEs públicas de ejemplo de la documentación o datos ficticios de prueba.
const ALLOW_CLABE_IN = new Set([
  "src/lib/demo/templates.ts",
  "src/tests/clabe.test.ts",
  "src/tests/settle.test.ts",
  "README.md",
  "design.md",
  "requirements.md",
]);

const RULES = [
  { id: "env-file", test: (f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example"), msg: "Archivo .env versionado" },
  { id: "db-file", test: (f) => /\.(db|db-wal|db-shm|db-journal|sqlite)$/.test(f), msg: "Base de datos versionada" },
  { id: "pem", test: (f) => /\.(pem|key|p12|pfx)$/.test(f), msg: "Llave privada versionada" },
];

const CONTENT_RULES = [
  { id: "webhook-secret", re: /whsec_[A-Za-z0-9+/=]{16,}/, msg: "Secreto de webhook (whsec_)" },
  { id: "private-key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, msg: "Llave privada" },
  {
    id: "assigned-secret",
    re: /\b(PEY_API_KEY|PEY_WEBHOOK_SECRET|SESSION_SECRET|DATA_ENCRYPTION_KEY|SUPERVISOR_PASSWORD_HASH)\s*[=:]\s*["']?([A-Za-z0-9_\-+/=$.]{12,})/,
    msg: "Variable secreta con valor",
  },
  { id: "bearer", re: /Bearer\s+[A-Za-z0-9_\-.]{24,}/, msg: "Token Bearer literal" },
  { id: "clabe", re: /(?<![0-9])[0-9]{18}(?![0-9])/, msg: "Posible CLABE completa (dato personal)", clabe: true },
];

function listFiles() {
  if (staged) {
    const out = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], { cwd: ROOT });
    return out.toString().split("\n").filter(Boolean);
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) walk(rel);
      } else files.push(rel.replace(/^\.\//, ""));
    }
  };
  walk(".");
  // En modo completo, los .env locales existen pero están ignorados por git: no son hallazgos.
  return files.filter((f) => !/(^|\/)\.env$/.test(f) && !/(^|\/)\.env\.local$/.test(f));
}

const findings = [];
for (const file of listFiles()) {
  if (IGNORE_FILES.has(path.basename(file))) continue;
  for (const r of RULES) if (r.test(file)) findings.push(`${file}: ${r.msg}`);
  let text;
  try {
    const abs = path.join(ROOT, file);
    if (statSync(abs).size > 1_000_000) continue;
    text = readFileSync(abs, "utf8");
  } catch {
    continue;
  }
  if (text.includes("\u0000")) continue; // binario
  text.split("\n").forEach((line, i) => {
    for (const r of CONTENT_RULES) {
      if (r.clabe && (ALLOW_CLABE_IN.has(file) || file.startsWith("src/tests/"))) continue;
      const m = line.match(r.re);
      if (!m) continue;
      if (r.id === "assigned-secret") {
        const after = line.slice((m.index ?? 0) + m[0].length);
        // Llamadas a función (p. ej. hashPassword(...)) o lecturas de env no son valores literales
        if (/^(""|''|process\.env|env\.)/.test(m[2] ?? "") || after.startsWith("(")) continue;
      }
      if (r.clabe && /^0+$/.test(m[0])) continue; // marcador de posición
      if (/scan-secrets-ignore/.test(line)) continue;
      findings.push(`${file}:${i + 1}: ${r.msg}`);
    }
  });
}

if (findings.length) {
  console.error("✖ Posibles secretos o datos personales detectados:\n  " + findings.join("\n  "));
  console.error("\nSi es un falso positivo, agrega el comentario `scan-secrets-ignore` en esa línea.");
  process.exit(1);
}
console.log("✔ Sin secretos detectados.");
