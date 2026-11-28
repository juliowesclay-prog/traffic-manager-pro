import "server-only";
import {
  buildAdSetParams,
  buildCampaignParams,
  buildTargeting,
  CAMPAIGN_OBJECTIVES,
  checkAdPolicy,
  describePlanAudience,
  describeSchedule,
  parseCampaignPlan,
  parseMetaSubmission,
  type CampaignPlan,
} from "@tmp/core";
import { decrypt, Prisma } from "@tmp/db";
import { audit } from "../audit";
import { prisma } from "../db";
import { sendToMeta } from "../marketing/meta-send";
import { rateLimit } from "../rate-limit";
import { capiSettings } from "./conversions";
import { metaByName } from "./index";
import { selectedAccount } from "./meta-actions";
import { MetaError, type MetaTargetingOption } from "./meta-gateway";

/**
 * Nova campanha (Criar campanhas na Meta, Etapa 1): cria campanha + conjunto (público, orçamento, datas)
 * + anúncio com um criativo APROVADO da biblioteca. Tudo nasce PAUSADO: nenhum real é gasto aqui.
 * Publicar (ativar) é a Etapa 2, com aprovação. Cada criação fica registrada (meta_campaign_builds)
 * e na auditoria. Se algo falhar no meio, o que já foi criado na Meta é apagado (estava pausado).
 */

export type BuildResult = { ok: true; message: string; id: string } | { ok: false; message: string };

/** Hoje em São Paulo (AAAA-MM-DD). */
export const todaySaoPaulo = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);

async function ready() {
  const { conn, account } = await selectedAccount();
  if (!conn?.tokenEnc || !account)
    return {
      ok: false as const,
      message: "Conecte a Meta e escolha a conta de anúncios no Gestor de Tráfego.",
    };
  if (!conn.scopes.includes("ads_management"))
    return {
      ok: false as const,
      message: "A conexão com a Meta não tem a permissão de gerenciar anúncios. Conecte de novo.",
    };
  return { ok: true as const, conn, account, token: decrypt(conn.tokenEnc), gw: metaByName(conn.provider) };
}

/** Busca de locais e interesses para a tela (limite por pessoa contra abuso da API da Meta). */
export async function searchTargeting(
  userId: string,
  kind: "local" | "interesse",
  query: string,
): Promise<{ ok: true; options: MetaTargetingOption[] } | { ok: false; message: string }> {
  const r = await ready();
  if (!r.ok) return r;
  if (!(await rateLimit(`meta-search:${userId}`, 120, 60 * 60)))
    return { ok: false, message: "Muitas buscas na última hora. Aguarde alguns minutos." };
  try {
    return { ok: true, options: await r.gw.publish.searchTargeting(r.token, kind, query) };
  } catch (e) {
    if (e instanceof MetaError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Tamanho estimado do público (pessoas por mês), antes de criar. */
export async function estimatePlan(
  userId: string,
  raw: Record<string, unknown>,
): Promise<{ ok: true; lower: number; upper: number } | { ok: false; message: string }> {
  const parsed = parseCampaignPlan(raw, todaySaoPaulo());
  if (!parsed.ok) return parsed;
  const r = await ready();
  if (!r.ok) return r;
  if (!(await rateLimit(`meta-estimate:${userId}`, 60, 60 * 60)))
    return { ok: false, message: "Muitas estimativas na última hora. Aguarde alguns minutos." };
  try {
    const est = await r.gw.publish.estimateAudience(
      r.token,
      r.account.accountId,
      buildTargeting(parsed.value),
      CAMPAIGN_OBJECTIVES[parsed.value.objective].optimization,
    );
    if (!est) return { ok: false, message: "A Meta não conseguiu estimar este público agora." };
    return { ok: true, ...est };
  } catch (e) {
    if (e instanceof MetaError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function createPausedCampaign(
  userId: string,
  raw: { plan: Record<string, unknown>; ad: Record<string, unknown>; creativeId: string },
  confirmedPolicy: boolean,
): Promise<BuildResult> {
  const today = todaySaoPaulo();
  const parsed = parseCampaignPlan(raw.plan, today);
  if (!parsed.ok) return parsed;
  const plan: CampaignPlan = parsed.value;
  // Confere o anúncio ANTES de criar qualquer coisa na Meta (o conjunto ainda não existe: id provisório).
  const ad = parseMetaSubmission({ ...raw.ad, adSetId: "0" });
  if (!ad.ok) return ad;
  if (!confirmedPolicy) {
    const policy = checkAdPolicy(ad.value.primaryText, ad.value.headline, ad.value.description);
    return {
      ok: false,
      message: policy.length
        ? `Revise o texto: ${policy.map((p) => p.motivo).join(" ")} Se estiver certo, marque a confirmação.`
        : "Confirme que revisou o anúncio e as políticas de anúncios da Meta.",
    };
  }

  const c = await prisma.creative.findFirst({ where: { id: raw.creativeId } });
  if (!c) return { ok: false, message: "Criativo não encontrado." };
  if (c.status !== "APROVADO" || !c.approvedVersion)
    return { ok: false, message: "Escolha um criativo aprovado na biblioteca." };

  const r = await ready();
  if (!r.ok) return r;
  const obj = CAMPAIGN_OBJECTIVES[plan.objective];
  const pixelId = obj.pixelEvent ? (await capiSettings()).datasetId : null;
  if (obj.pixelEvent && !pixelId)
    return {
      ok: false,
      message:
        "Este objetivo precisa do pixel (conjunto de dados). Informe o ID em Gestor de Tráfego › Conversões, ou escolha Tráfego.",
    };
  if (!(await rateLimit(`meta-campaign:${userId}`, 10, 60 * 60)))
    return { ok: false, message: "Muitas campanhas criadas na última hora. Aguarde." };

  let build;
  try {
    build = await prisma.metaCampaignBuild.create({
      data: {
        accountId: r.account.accountId,
        name: plan.name,
        objective: plan.objective,
        dailyBudgetCents: plan.dailyBudgetCents,
        lifetimeBudgetCents: plan.lifetimeBudgetCents,
        schedule: plan.schedule ? { ...plan.schedule } : Prisma.DbNull,
        startDate: plan.startDate,
        endDate: plan.endDate,
        audience: {
          locations: plan.locations,
          ageMin: plan.ageMin,
          ageMax: plan.ageMax,
          gender: plan.gender,
          interests: plan.interests,
          advantageAudience: plan.advantageAudience,
        },
        audienceSummary: describePlanAudience(plan),
        creativeId: c.id,
        isDemo: r.conn.provider === "simulado",
        createdById: userId,
      } as Prisma.MetaCampaignBuildUncheckedCreateInput,
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return { ok: false, message: "Já existe uma campanha sendo criada. Aguarde terminar." };
    throw e;
  }

  const pub = r.gw.publish;
  const step = { now: "criação da campanha" };
  let campaignId: string | null = null;
  try {
    campaignId = await pub.createCampaign(r.token, r.account.accountId, buildCampaignParams(plan));
    step.now = "criação do conjunto (público e orçamento)";
    const adSetId = await pub.createAdSet(
      r.token,
      r.account.accountId,
      buildAdSetParams(plan, campaignId, pixelId, today),
    );
    await prisma.metaCampaignBuild.update({
      where: { id: build.id },
      data: { metaCampaignId: campaignId, metaAdSetId: adSetId },
    });
    step.now = "criação do anúncio";
    const sent = await sendToMeta(userId, c.id, raw.ad, true, { newAdSet: { adSetId, campaignId } });
    if (!sent.ok) throw new BuildStepError(sent.message);
    const sub = sent.id ? await prisma.metaAdSubmission.findFirst({ where: { id: sent.id } }) : null;
    if (!sub?.metaAdId) throw new BuildStepError("A Meta não devolveu o anúncio.");

    await prisma.metaCampaignBuild.update({
      where: { id: build.id },
      data: { status: "CRIADA", submissionId: sub.id, metaAdId: sub.metaAdId, finishedAt: new Date() },
    });
    await audit({
      actorId: userId,
      action: "traffic.campaign_created",
      entity: "MetaCampaignBuild",
      entityId: build.id,
      after: {
        conta: r.account.accountId,
        campanha: campaignId,
        conjunto: adSetId,
        anuncio: sub.metaAdId,
        objetivo: plan.objective,
        orcamentoDiario: plan.dailyBudgetCents,
        orcamentoTotal: plan.lifetimeBudgetCents,
        horarios: plan.schedule ? describeSchedule(plan.schedule) : null,
        inicio: plan.startDate,
        fim: plan.endDate,
        status: "PAUSED",
        demo: r.conn.provider === "simulado",
      },
    });
    return {
      ok: true,
      id: build.id,
      message: `Campanha “${plan.name}” criada na Meta, PAUSADA. Nada foi gasto.`,
    };
  } catch (e) {
    const msg =
      e instanceof MetaError || e instanceof BuildStepError
        ? e.message
        : "Erro inesperado ao criar a campanha.";
    const detail = e instanceof MetaError ? (e.detail ?? "") : e instanceof BuildStepError ? "" : String(e);
    console.error("nova-campanha", step.now, detail);
    // Limpeza: apaga a campanha pausada criada pela metade (o conjunto e o anúncio vão junto).
    let cleaned = false;
    if (campaignId) {
      try {
        await pub.deleteCreatedCampaign(r.token, campaignId);
        cleaned = true;
      } catch (err) {
        console.error("nova-campanha limpeza", err instanceof MetaError ? err.detail : String(err));
      }
    }
    await prisma.metaCampaignBuild.update({
      where: { id: build.id },
      data: {
        status: "FALHOU",
        error:
          `${step.now}: ${msg} ${detail}${campaignId && !cleaned ? " (campanha pausada ficou na Meta)" : ""}`.slice(
            0,
            500,
          ),
        finishedAt: new Date(),
      },
    });
    await audit({
      actorId: userId,
      action: "traffic.campaign_create_failed",
      entity: "MetaCampaignBuild",
      entityId: build.id,
      after: { etapa: step.now, campanha: campaignId, apagada: cleaned, erro: detail.slice(0, 200) },
    });
    if (!(e instanceof MetaError) && !(e instanceof BuildStepError)) throw e;
    const leftover =
      campaignId && !cleaned ? " A campanha ficou PAUSADA na Meta; apague no Gerenciador se quiser." : "";
    // O envio do anúncio já explica a etapa que falhou; não repete.
    const where = e instanceof BuildStepError ? "" : ` (falhou na ${step.now}; nada foi ativado)`;
    return { ok: false, message: `${msg}${where}${leftover}` };
  }
}

class BuildStepError extends Error {}

export async function campaignBuilds() {
  return prisma.metaCampaignBuild.findMany({
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { creative: { select: { name: true } } },
  });
}

/** Checklist "Primeiros passos na Meta": o que a empresa precisa ter feito uma vez. */
export async function metaReadiness() {
  const { conn, account } = await selectedAccount();
  const capi = conn ? await capiSettings() : null;
  let pages: { id: string; instagramId: string | null }[] = [];
  let pagesChecked = false;
  if (conn?.tokenEnc && account) {
    try {
      pages = await metaByName(conn.provider).publish.pages(decrypt(conn.tokenEnc), account.accountId);
      pagesChecked = true;
    } catch {
      pagesChecked = false;
    }
  }
  return {
    demo: conn?.provider === "simulado",
    connected: !!conn,
    manage: !!conn?.scopes.includes("ads_management"),
    pagePermission: !!conn?.scopes.includes("pages_manage_ads"),
    account: account
      ? { id: account.accountId, name: account.name, active: account.accountStatus === 1 }
      : null,
    page: pagesChecked ? pages.length > 0 : null,
    instagram: pagesChecked ? pages.some((p) => p.instagramId) : null,
    pixel: !!capi?.datasetId,
  };
}
