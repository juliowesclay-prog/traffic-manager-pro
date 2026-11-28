"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCompanyStaff } from "@/server/auth";
import {
  createPausedCampaign,
  estimatePlan,
  searchTargeting,
  type BuildResult,
} from "@/server/traffic/campaign-builder";
import { deleteCampaignDraft, saveCampaignDraft } from "@/server/traffic/campaign-drafts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

const planFrom = (f: FormData) => ({
  name: str(f, "nome_campanha"),
  objective: str(f, "objetivo"),
  budgetType: str(f, "tipo_orcamento"),
  dailyBudget: str(f, "orcamento"),
  startDate: str(f, "inicio"),
  endDate: str(f, "fim"),
  scheduleOn: f.get("programar") === "on",
  scheduleDays: f.getAll("dias").map(String),
  scheduleRanges: str(f, "faixas"),
  locations: str(f, "locais"),
  ageMin: str(f, "idade_min"),
  ageMax: str(f, "idade_max"),
  gender: str(f, "genero"),
  interests: str(f, "interesses"),
  advantageAudience: f.get("advantage") === "on",
});

const adFrom = (f: FormData) => ({
  pageId: str(f, "pagina"),
  instagramId: str(f, "instagram"),
  adName: str(f, "nome_anuncio"),
  primaryText: str(f, "texto"),
  headline: str(f, "titulo"),
  description: str(f, "descricao"),
  link: str(f, "link"),
  callToAction: str(f, "cta"),
});

const PATH = "/admin/trafego/campanhas/nova";

/** Busca de locais ou interesses (chamada direto pela tela, sem formulário). */
export async function searchTargetingAction(kind: string, query: string) {
  const { user } = await requireCompanyStaff("traffic:approve");
  if (kind !== "local" && kind !== "interesse") return { ok: false as const, message: "Busca inválida." };
  return searchTargeting(user.id, kind, String(query).slice(0, 80));
}

export async function estimateAction(f: FormData) {
  const { user } = await requireCompanyStaff("traffic:approve");
  return estimatePlan(user.id, planFrom(f));
}

export async function createCampaignAction(_: BuildResult | undefined, f: FormData): Promise<BuildResult> {
  const { user } = await requireCompanyStaff("traffic:approve");
  const draftId = str(f, "rascunho");
  // "Salvar rascunho": guarda o que está na tela, sem conferir nem enviar nada à Meta.
  if (f.get("acao") === "rascunho") {
    const d = await saveCampaignDraft(user.id, draftId || null, {
      ...planFrom(f),
      ...adFrom(f),
      creativeId: str(f, "criativo"),
    });
    if (!d.ok) return d;
    revalidatePath(PATH);
    redirect(`${PATH}?rascunho=${d.id}&salvo=1`);
  }
  const creativeId = str(f, "criativo");
  if (!UUID.test(creativeId)) return { ok: false, message: "Escolha o criativo do anúncio." };
  const r = await createPausedCampaign(
    user.id,
    {
      creativeId,
      plan: planFrom(f),
      ad: adFrom(f),
    },
    f.get("confirmo") === "on",
  );
  // Campanha criada a partir de um rascunho: o rascunho já foi usado e sai da lista.
  if (r.ok && draftId) await deleteCampaignDraft(user.id, draftId, "usado");
  revalidatePath(PATH);
  revalidatePath("/admin/marketing/enviar-meta");
  if (r.ok) redirect(`${PATH}?criada=${r.id}`);
  return r;
}

export async function deleteDraftAction(f: FormData) {
  const { user } = await requireCompanyStaff("traffic:approve");
  await deleteCampaignDraft(user.id, str(f, "rascunho"), "apagado");
  revalidatePath(PATH);
  redirect(PATH);
}
