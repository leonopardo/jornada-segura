-- CreateTable
CREATE TABLE "Sequence" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "value" INTEGER NOT NULL DEFAULT 0
);

-- CreateTable
CREATE TABLE "Worker" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fullName" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "phoneEnc" TEXT NOT NULL,
    "phoneLast4" TEXT NOT NULL,
    "clabeEnc" TEXT NOT NULL,
    "clabeLast4" TEXT NOT NULL,
    "clabeHash" TEXT NOT NULL,
    "bankCode" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "peyBankAccountId" TEXT,
    "bankAccountStatus" TEXT NOT NULL DEFAULT 'NOT_REGISTERED',
    "bankAccountError" TEXT,
    "bankAccountCheckedAt" DATETIME,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Jornada" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "folio" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "site" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "payType" TEXT NOT NULL,
    "rateCents" INTEGER NOT NULL,
    "unitLabel" TEXT,
    "unitsTarget" INTEGER,
    "unitsDone" INTEGER,
    "scheduledStart" DATETIME NOT NULL,
    "scheduledEnd" DATETIME NOT NULL,
    "checkInAt" DATETIME NOT NULL,
    "checkOutAt" DATETIME,
    "closingNote" TEXT,
    "evidenceFile" TEXT,
    "evidenceMime" TEXT,
    "complianceScore" INTEGER,
    "complianceLevel" TEXT,
    "complianceFindings" TEXT,
    "suggestedAmountCents" INTEGER,
    "approvedAmountCents" INTEGER,
    "adjustmentReason" TEXT,
    "approvalNote" TEXT,
    "approvedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'EN_CURSO',
    "paidAt" DATETIME,
    "receiptToken" TEXT NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Jornada_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PaymentRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jornadaId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "numRef" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "concept" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "bankAccountIdSent" TEXT,
    "payerPhoneLast4" TEXT,
    "codiQrId" TEXT,
    "qrString" TEXT,
    "peyTransactionId" TEXT,
    "codiId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CREATING',
    "errorCode" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PaymentRequest_jornadaId_fkey" FOREIGN KEY ("jornadaId") REFERENCES "Jornada" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "transactionId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "jornadaId" TEXT,
    "paymentRequestId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "expectedAmountCents" INTEGER,
    "concept" TEXT NOT NULL,
    "numRef" TEXT NOT NULL,
    "codiQrId" TEXT,
    "bankAccountId" TEXT,
    "destination" TEXT,
    "trackingKey" TEXT,
    "payerClabeLast4" TEXT,
    "datePaid" DATETIME NOT NULL,
    "reconciliationStatus" TEXT NOT NULL,
    "verifiedAt" DATETIME,
    "feeCents" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Payment_jornadaId_fkey" FOREIGN KEY ("jornadaId") REFERENCES "Jornada" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Payment_paymentRequestId_fkey" FOREIGN KEY ("paymentRequestId") REFERENCES "PaymentRequest" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "webhookId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "payloadRedacted" TEXT NOT NULL,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "details" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Worker_clabeHash_key" ON "Worker"("clabeHash");

-- CreateIndex
CREATE UNIQUE INDEX "Worker_peyBankAccountId_key" ON "Worker"("peyBankAccountId");

-- CreateIndex
CREATE INDEX "Worker_bankAccountStatus_idx" ON "Worker"("bankAccountStatus");

-- CreateIndex
CREATE UNIQUE INDEX "Jornada_folio_key" ON "Jornada"("folio");

-- CreateIndex
CREATE UNIQUE INDEX "Jornada_receiptToken_key" ON "Jornada"("receiptToken");

-- CreateIndex
CREATE INDEX "Jornada_status_idx" ON "Jornada"("status");

-- CreateIndex
CREATE INDEX "Jornada_paidAt_idx" ON "Jornada"("paidAt");

-- CreateIndex
CREATE INDEX "Jornada_updatedAt_idx" ON "Jornada"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRequest_codiQrId_key" ON "PaymentRequest"("codiQrId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRequest_peyTransactionId_key" ON "PaymentRequest"("peyTransactionId");

-- CreateIndex
CREATE INDEX "PaymentRequest_jornadaId_status_idx" ON "PaymentRequest"("jornadaId", "status");

-- CreateIndex
CREATE INDEX "PaymentRequest_numRef_amountCents_idx" ON "PaymentRequest"("numRef", "amountCents");

-- CreateIndex
CREATE INDEX "PaymentRequest_updatedAt_idx" ON "PaymentRequest"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_transactionId_key" ON "Payment"("transactionId");

-- CreateIndex
CREATE INDEX "Payment_reconciliationStatus_idx" ON "Payment"("reconciliationStatus");

-- CreateIndex
CREATE INDEX "Payment_datePaid_idx" ON "Payment"("datePaid");

-- CreateIndex
CREATE INDEX "Payment_updatedAt_idx" ON "Payment"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEvent_webhookId_key" ON "WebhookEvent"("webhookId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
