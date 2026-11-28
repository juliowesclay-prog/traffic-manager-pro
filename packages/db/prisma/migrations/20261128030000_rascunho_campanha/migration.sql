-- Rascunhos da Nova campanha (guardados no sistema, nada vai para a Meta).
CREATE TABLE "meta_campaign_drafts" (
    "id" UUID NOT NULL,
    "companyId" UUID NOT NULL DEFAULT (current_setting('app.company_id'))::uuid,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdById" UUID NOT NULL,
    "updatedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meta_campaign_drafts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "meta_campaign_drafts_companyId_updatedAt_idx" ON "meta_campaign_drafts"("companyId", "updatedAt");
