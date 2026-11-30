-- AlterTable

ALTER TABLE "companies" ADD COLUMN     "aiPlan" TEXT NOT NULL DEFAULT 'essencial';

-- CreateTable
CREATE TABLE "ai_usage" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL DEFAULT (current_setting('app.company_id'))::uuid,
    "feature" TEXT NOT NULL,
    "credits" INTEGER NOT NULL,
    "fromPlan" INTEGER NOT NULL,
    "fromExtra" INTEGER NOT NULL,
    "refId" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refundedAt" TIMESTAMP(3),

    CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_credit_grants" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL,
    "credits" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_credit_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_usage_companyId_createdAt_idx" ON "ai_usage"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_refId_idx" ON "ai_usage"("refId");

-- CreateIndex
CREATE INDEX "ai_credit_grants_companyId_idx" ON "ai_credit_grants"("companyId");


-- Travas escritas à mão: planos e ações conhecidos, créditos coerentes.
-- Ação nova de IA exige migration que troque o CHECK de "feature".
ALTER TABLE "companies" ADD CONSTRAINT "companies_ai_plan_check" CHECK ("aiPlan" IN ('essencial', 'profissional', 'avancado'));
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_feature_check" CHECK ("feature" IN ('analise', 'estudio', 'estudio_ajuste', 'imagem', 'transcricao', 'video'));
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_credits_check" CHECK ("credits" > 0 AND "fromPlan" >= 0 AND "fromExtra" >= 0 AND "fromPlan" + "fromExtra" = "credits");
ALTER TABLE "ai_credit_grants" ADD CONSTRAINT "ai_credit_grants_credits_check" CHECK ("credits" > 0 AND "credits" <= 100000);
