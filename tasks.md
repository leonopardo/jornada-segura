# Jornada Segura — Plan de tareas

Leyenda: `[x]` hecho · `[ ]` pendiente. Cada tarea referencia requerimientos (`RF`/`RNF`) y secciones de `design.md` (`§`).

## Decisiones cerradas (respuestas a design.md §16)
1. Push `/codi/pn` → teléfono del **pagador** (`DEFAULT_PAYER_PHONE` o capturado). Teléfono del trabajador → recibo por WhatsApp.
2. Fallback a cuenta concentradora permitido para todas las jornadas, con aviso en modal, recibo y póliza (cuenta puente `107.05.01`).
3. Railway + volumen en `/data` (`DATABASE_URL=file:/data/jornada-segura.db`, `EVIDENCE_DIR=/data/evidence`) + Dockerfile. Pruebas locales con `cloudflared`.
4. Una sola contraseña de supervisor (`SUPERVISOR_PASSWORD_HASH`).
5. Evidencia re-codificada con `sharp` (sin EXIF/GPS).
6. Cuentas: `601.01.01` gasto, `102.01.01` bancos, `107.05.01` puente.
7. Node no está instalado en el equipo → se usa Node 22 LTS portátil para compilar; el equipo instala `nodejs npm` con pacman.
8. Hay `PEY_API_KEY` real → no se implementa modo offline; el simulador se conserva y va apagado en el Dockerfile.

## Versiones fijadas
Next 15.5.x · React 19.1.x · Prisma 6.19.x · zod 3.25 · Tailwind 3.4 · Vitest 3.2 · TypeScript 5.9 · Node 22 LTS.
(Se eligieron líneas estables con parches de seguridad publicados, en lugar de las mayores más recientes, para minimizar riesgo de incompatibilidades durante el hackatón.)

---

## Fase 0 — Andamiaje y seguridad del repositorio
- [x] 0.1 `package.json`, `tsconfig.json` (strict), `next.config.mjs` (`poweredByHeader:false`, cabeceras), Tailwind, Vitest. — RNF-6
- [x] 0.2 `.gitignore`, `.dockerignore`, `.env.example` sin valores. — RNF-1.2
- [x] 0.3 `scripts/scan-secrets.mjs` + `.githooks/pre-commit` (gitleaks si existe + escáner propio) + `.gitleaks.toml`. — RNF-1.2
- [x] 0.4 `scripts/setup-env.mjs` (genera `.env` local con secretos aleatorios y hash de contraseña) y `scripts/hash-password.mjs`. — RF-1
- [x] 0.5 CI de GitHub Actions: typecheck, tests, gitleaks. — RNF-1.2

## Fase 1 — Núcleo de dominio y librerías
- [x] 1.1 `prisma/schema.prisma` + migración inicial. — §3
- [x] 1.2 `env.ts` (zod, lazy, fail-fast, bloqueo de `NEXT_PUBLIC_*` secretos), `db.ts` (WAL, 1 conexión). — RNF-1.1
- [x] 1.3 `logger.ts` con redacción. — RNF-1.4
- [x] 1.4 `crypto.ts` (AES-256-GCM, HMAC, tokens). — RNF-1.3
- [x] 1.5 `money.ts`, `time.ts` (CDMX), `clabe.ts` (dígito verificador + bancos), `sequence.ts`. — RF-3.2
- [x] 1.6 `jornada-state.ts` (máquina de estados). — §4
- [x] 1.7 `compliance.ts` (analizador). — RF-6, §7
- [x] 1.8 `pey.ts` (cliente único de Pey). — RF-4, RF-7, §6

## Fase 2 — Seguridad de la aplicación
- [x] 2.1 `session.ts` (JWT con jose), `password.ts` (scrypt), `rate-limit.ts`, `http.ts` (errores genéricos, Origin, sesión). — RF-1, RNF-1
- [x] 2.2 `middleware.ts`: autenticación, CSP con nonce, cabeceras. — RNF-1.7
- [x] 2.3 `/api/auth/login`, `/api/auth/logout`, página `/login`. — RF-1

## Fase 3 — Trabajadores
- [x] 3.1 Servicio de alta (`workers.ts`) con cifrado, duplicados por HMAC y `registerBankAccount`. — RF-3, RF-4
- [x] 3.2 `GET/POST /api/workers`, `POST /api/workers/:id/refresh-bank-account`. — §5.3
- [x] 3.3 UI `/trabajadores` (formulario + tabla + insignias). — RF-3

## Fase 4 — Jornadas
- [x] 4.1 `evidence.ts` (magic bytes, sharp, almacenamiento privado). — RNF-1.9
- [x] 4.2 APIs: crear, listar (ETag), detalle, status, checkout, approve, reject, cancel, evidencia, share. — §5.4
- [x] 4.3 UI `/jornadas`: tablero, alta, cierre con evidencia, panel de cumplimiento, aprobación. — RF-5, RF-6

## Fase 5 — Liquidación CoDi y webhook
- [x] 5.1 `payments/create-request.ts` (intent-first, reutilización de cobro vigente). — §8.1
- [x] 5.2 `payments/settle.ts` (idempotencia, excedente, discrepancia, sin cobro). — §8.2
- [x] 5.3 `payments/reconcile.ts` (`GET /transaction/{id}`). — §8.3
- [x] 5.4 `webhooks/verify.ts` + `POST /api/webhooks/pey`. — RF-8, §8.4
- [x] 5.5 `POST /api/jornadas/:id/payment-requests`. — §5.5
- [x] 5.6 UI: modal de liquidación (QR / Push), cuenta regresiva, confirmación en vivo. — RF-7

## Fase 6 — Recibo, contabilidad y dashboard
- [x] 6.1 `/recibo/[jornadaId]?t=` (token, noindex, marca de agua si simulado). — RF-10
- [x] 6.2 `accounting/csv.ts` + `/api/accounting/*` + UI `/contabilidad`. — RF-11, §11
- [x] 6.3 `kpis.ts` + `/api/dashboard/kpis` + UI dashboard con propuesta de valor. — RF-2

## Fase 7 — Demo y simulador
- [x] 7.1 Plantillas demo (Eventos, Obra, Logística + guardias, jornada de $0.01). — RF-9
- [x] 7.2 `/api/demo/load`, `/api/demo/clear`. — RF-9
- [x] 7.3 Simulador (`/api/simulator/*` + barra inferior). — RF-12

## Fase 8 — Pruebas, despliegue y documentación
- [x] 8.1 Pruebas Vitest: clabe, pey, verify, settle, compliance, csv, estado. — RNF-6, §14
- [x] 8.2 Dockerfile (simulador apagado) + `railway.json`. — §15 (no probado localmente: Docker no está instalado en el equipo)
- [x] 8.3 README: propuesta de valor, uso de la API de Pey, instalación, variables, prueba real de $0.01, webhook, declaración de terceros, aviso fiscal. — RF-13
- [x] 8.4 Verificación final: `typecheck`, `test`, `build`, escaneo de secretos.

## Fase 9 — Enlace de evidencia del trabajador
- [x] 9.1 `signed-token.ts`: HMAC con propósito `evidence` ligado al `jornadaId`, llave derivada de `SESSION_SECRET`, vence en 24 h. — §5.10
- [x] 9.2 `POST /api/public/jornadas/[id]/evidencia?t=`: token, rate limit, estado `EN_CURSO`, cuerpo acotado, mismo sanitizador de imagen y mismo analizador.
- [x] 9.3 Página pública `/evidencia/[id]` móvil-first, sin barra del supervisor, con confirmación.
- [x] 9.4 Botón "Enviar enlace al trabajador" en tarjetas `EN_CURSO` (portapapeles + WhatsApp). "Registrar salida" se conserva.
- [x] 9.5 Pruebas: 6 unitarias del token, 42 de punta a punta y flujo real en navegador móvil; `npm run build` sin errores.
