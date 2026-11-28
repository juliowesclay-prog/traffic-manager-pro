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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

const planFrom = (f: FormData) => ({
  name: str(f, "nome_campanha"),
  objective: str(f, "objetivo"),
  dailyBudget: str(f, "orcamento"),
  startDate: str(f, "inicio"),
  endDate: str(f, "fim"),
  locations: str(f, "locais"),
  ageMin: str(f, "idade_min"),
  ageMax: str(f, "idade_max"),
  gender: str(f, "genero"),
  interests: str(f, "interesses"),
  advantageAudience: f.get("advantage") === "on",
});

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
  const creativeId = str(f, "criativo");
  if (!UUID.test(creativeId)) return { ok: false, message: "Escolha o criativo do anúncio." };
  const r = await createPausedCampaign(
    user.id,
    {
      creativeId,
      plan: planFrom(f),
      ad: {
        pageId: str(f, "pagina"),
        instagramId: str(f, "instagram"),
        adName: str(f, "nome_anuncio"),
        primaryText: str(f, "texto"),
        headline: str(f, "titulo"),
        description: str(f, "descricao"),
        link: str(f, "link"),
        callToAction: str(f, "cta"),
      },
    },
    f.get("confirmo") === "on",
  );
  revalidatePath("/admin/trafego/campanhas/nova");
  revalidatePath("/admin/marketing/enviar-meta");
  if (r.ok) redirect(`/admin/trafego/campanhas/nova?criada=${r.id}`);
  return r;
}
