import "server-only";
import { parseCampaignDraft, type CampaignDraftData } from "@tmp/core";
import type { Prisma } from "@tmp/db";
import { audit } from "../audit";
import { prisma } from "../db";

/**
 * Rascunhos da Nova campanha: guardam o que foi digitado para continuar depois.
 * Nada vai para a Meta e nada é conferido além do formato (a conferência completa é na criação).
 */

const MAX_DRAFTS = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DraftResult = { ok: true; id: string; message: string } | { ok: false; message: string };

export async function saveCampaignDraft(
  userId: string,
  draftId: string | null,
  raw: Record<string, unknown>,
): Promise<DraftResult> {
  const data = parseCampaignDraft(raw);
  const name = data.name || "Rascunho sem nome";
  const json = data as unknown as Prisma.InputJsonValue;
  if (draftId && UUID.test(draftId)) {
    const found = await prisma.metaCampaignDraft.findFirst({ where: { id: draftId }, select: { id: true } });
    if (found) {
      await prisma.metaCampaignDraft.update({
        where: { id: found.id },
        data: { name, data: json, updatedById: userId },
      });
      await audit({
        actorId: userId,
        action: "traffic.campaign_draft_saved",
        entity: "MetaCampaignDraft",
        entityId: found.id,
        after: { nome: name },
      });
      return { ok: true, id: found.id, message: `Rascunho “${name}” salvo. Nada foi enviado à Meta.` };
    }
  }
  if ((await prisma.metaCampaignDraft.count()) >= MAX_DRAFTS)
    return { ok: false, message: `Limite de ${MAX_DRAFTS} rascunhos. Apague alguns antes de salvar outro.` };
  const d = await prisma.metaCampaignDraft.create({
    data: {
      name,
      data: json,
      createdById: userId,
      updatedById: userId,
    } as Prisma.MetaCampaignDraftUncheckedCreateInput,
  });
  await audit({
    actorId: userId,
    action: "traffic.campaign_draft_saved",
    entity: "MetaCampaignDraft",
    entityId: d.id,
    after: { nome: name, novo: true },
  });
  return { ok: true, id: d.id, message: `Rascunho “${name}” salvo. Nada foi enviado à Meta.` };
}

export async function campaignDrafts() {
  return prisma.metaCampaignDraft.findMany({
    orderBy: { updatedAt: "desc" },
    take: MAX_DRAFTS,
    select: { id: true, name: true, updatedAt: true, data: true },
  });
}

/** Um rascunho para abrir na tela (dados limpos de novo, por segurança). */
export async function campaignDraft(id: string): Promise<{ id: string; data: CampaignDraftData } | null> {
  if (!UUID.test(id)) return null;
  const d = await prisma.metaCampaignDraft.findFirst({ where: { id } });
  if (!d) return null;
  return { id: d.id, data: parseCampaignDraft((d.data ?? {}) as Record<string, unknown>) };
}

export async function deleteCampaignDraft(userId: string, id: string, reason: "apagado" | "usado") {
  if (!UUID.test(id)) return false;
  const d = await prisma.metaCampaignDraft.findFirst({ where: { id }, select: { id: true, name: true } });
  if (!d) return false;
  await prisma.metaCampaignDraft.delete({ where: { id: d.id } });
  await audit({
    actorId: userId,
    action: "traffic.campaign_draft_deleted",
    entity: "MetaCampaignDraft",
    entityId: d.id,
    before: { nome: d.name },
    after: { motivo: reason },
  });
  return true;
}
