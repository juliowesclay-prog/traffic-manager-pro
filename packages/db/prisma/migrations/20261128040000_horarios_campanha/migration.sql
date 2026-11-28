-- Nova campanha: orçamento total e programação de dias e horários.
ALTER TABLE "meta_campaign_builds" ALTER COLUMN "dailyBudgetCents" DROP NOT NULL;
ALTER TABLE "meta_campaign_builds" ADD COLUMN "lifetimeBudgetCents" INTEGER;
ALTER TABLE "meta_campaign_builds" ADD COLUMN "schedule" JSONB;

-- Travas escritas à mão (o Prisma não expressa):
-- OU orçamento diário (R$ 6 a R$ 10 mil), OU orçamento total (mínimo R$ 6, com término); nunca os dois.
ALTER TABLE "meta_campaign_builds" DROP CONSTRAINT "meta_campaign_builds_budget_ok";
ALTER TABLE "meta_campaign_builds" ADD CONSTRAINT "meta_campaign_builds_budget_ok" CHECK (
  ("dailyBudgetCents" BETWEEN 600 AND 1000000 AND "lifetimeBudgetCents" IS NULL)
  OR ("dailyBudgetCents" IS NULL AND "lifetimeBudgetCents" >= 600 AND "endDate" IS NOT NULL)
);
-- horários só com orçamento total (regra da Meta).
ALTER TABLE "meta_campaign_builds" ADD CONSTRAINT "meta_campaign_builds_schedule_ok"
  CHECK ("schedule" IS NULL OR "lifetimeBudgetCents" IS NOT NULL);
