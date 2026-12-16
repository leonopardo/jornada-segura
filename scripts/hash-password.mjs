#!/usr/bin/env node
// Genera SUPERVISOR_PASSWORD_HASH sin que la contraseña quede en el historial del shell.
// Uso: npm run hash-password   (pide la contraseña de forma interactiva)
import { createInterface } from "node:readline";
import { hashPassword } from "./password-hash.mjs";

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  // Oculta lo que se escribe
  rl._writeToOutput = function (s) {
    if (s.includes(question)) process.stdout.write(s);
  };
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    }),
  );
}

const pwd = await ask("Contraseña del supervisor (mín. 10 caracteres): ");
const confirm = await ask("Confirma la contraseña: ");
if (pwd !== confirm) {
  console.error("Las contraseñas no coinciden.");
  process.exit(1);
}
try {
  console.log("\nAgrega esta línea a tu .env o a las variables de Railway:\n");
  console.log(`SUPERVISOR_PASSWORD_HASH='${hashPassword(pwd)}'`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
