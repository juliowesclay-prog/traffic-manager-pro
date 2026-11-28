-- CreateEnum
CREATE TYPE "MetaCampaignBuildStatus" AS ENUM ('CRIANDO', 'CRIADA', 'FALHOU');

-- CreateTable
CREATE TABLE "meta_campaign_builds" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL DEFAULT (current_setting('app.company_id'))::uuid,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "dailyBudgetCents" INTEGER NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "audience" JSONB NOT NULL,
    "audienceSummary" TEXT NOT NULL,
    "creativeId" UUID NOT NULL,
    "submissionId" UUID,
    "metaCampaignId" TEXT,
    "metaAdSetId" TEXT,
    "metaAdId" TEXT,
    "status" "MetaCampaignBuildStatus" NOT NULL DEFAULT 'CRIANDO',
    "error" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "meta_campaign_builds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "meta_campaign_builds_companyId_createdAt_idx" ON "meta_campaign_builds"("companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "meta_campaign_builds" ADD CONSTRAINT "meta_campaign_builds_creativeId_fkey" FOREIGN KEY ("creativeId") REFERENCES "creatives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Travas escritas à mão (o Prisma não expressa):
-- uma campanha sendo criada por vez em cada empresa (evita campanha duplicada com clique duplo);
CREATE UNIQUE INDEX "meta_campaign_builds_one_running" ON "meta_campaign_builds" ("companyId") WHERE "status" = 'CRIANDO';
-- orçamento diário entre R$ 6 e R$ 10 mil (o mesmo limite da tela);
ALTER TABLE "meta_campaign_builds" ADD CONSTRAINT "meta_campaign_builds_budget_ok"
  CHECK ("dailyBudgetCents" BETWEEN 600 AND 1000000);
-- término depois do início (datas AAAA-MM-DD comparam como texto);
ALTER TABLE "meta_campaign_builds" ADD CONSTRAINT "meta_campaign_builds_dates_ok"
  CHECK ("endDate" IS NULL OR "endDate" >= "startDate");
-- criada = a Meta devolveu campanha, conjunto e anúncio.
ALTER TABLE "meta_campaign_builds" ADD CONSTRAINT "meta_campaign_builds_created_ok"
  CHECK ("status" <> 'CRIADA' OR ("metaCampaignId" IS NOT NULL AND "metaAdSetId" IS NOT NULL AND "metaAdId" IS NOT NULL AND "finishedAt" IS NOT NULL));
