/**
 * Nova campanha (Criar campanhas na Meta, Etapa 1): regras puras para montar campanha, conjunto
 * (público, orçamento, datas) e os parâmetros enviados à Marketing API.
 * Regra do sistema: campanha e conjunto SEMPRE nascem PAUSADOS. Publicar é outra etapa, com aprovação.
 * Nada aqui chama a Meta.
 */
import { addDays, type IsoDate } from "./dates";
import { parseBRL, type Cents } from "./money";

/** Objetivos oferecidos no MVP (os que levam a pessoa ao site). Cadastro por formulário vem na Etapa 4. */
export const CAMPAIGN_OBJECTIVES = {
  TRAFEGO: {
    label: "Tráfego para o site",
    hint: "Mais pessoas clicando e visitando o site.",
    meta: "OUTCOME_TRAFFIC",
    optimization: "LINK_CLICKS",
    pixelEvent: null,
  },
  CADASTROS: {
    label: "Cadastros no site",
    hint: "Pessoas que preenchem o cadastro no site (precisa do pixel).",
    meta: "OUTCOME_LEADS",
    optimization: "OFFSITE_CONVERSIONS",
    pixelEvent: "LEAD",
  },
  VENDAS: {
    label: "Vendas no site",
    hint: "Pessoas que compram no site (precisa do pixel).",
    meta: "OUTCOME_SALES",
    optimization: "OFFSITE_CONVERSIONS",
    pixelEvent: "PURCHASE",
  },
  RECONHECIMENTO: {
    label: "Reconhecimento da marca",
    hint: "Alcançar o maior número de pessoas da região.",
    meta: "OUTCOME_AWARENESS",
    optimization: "REACH",
    pixelEvent: null,
  },
} as const;
export type CampaignObjective = keyof typeof CAMPAIGN_OBJECTIVES;

export const CAMPAIGN_GENDERS = { TODOS: "Todos", MULHERES: "Mulheres", HOMENS: "Homens" } as const;
export type CampaignGender = keyof typeof CAMPAIGN_GENDERS;

export const CAMPAIGN_LIMITS = {
  name: 120,
  /** Orçamento diário mínimo aceito (a Meta recusa valores muito baixos). */
  minDailyCents: 600,
  /** Proteção contra erro de digitação: R$ 10 mil por dia. Acima disso, só no Gerenciador. */
  maxDailyCents: 1_000_000,
  maxDays: 365,
  maxLocations: 25,
  maxInterests: 10,
  ageMin: 18,
  ageMax: 65,
} as const;

/** Local escolhido na busca da Meta. "pais" usa o código ISO (BR); estado e cidade usam a chave da Meta. */
export type CampaignLocation = { type: "pais" | "estado" | "cidade"; key: string; name: string };
export type CampaignInterest = { id: string; name: string };

export interface CampaignPlan {
  name: string;
  objective: CampaignObjective;
  dailyBudgetCents: Cents;
  /** AAAA-MM-DD. Hoje = começa quando for publicada. */
  startDate: IsoDate;
  endDate: IsoDate | null;
  locations: CampaignLocation[];
  ageMin: number;
  ageMax: number;
  gender: CampaignGender;
  interests: CampaignInterest[];
  /** Público Advantage+: a Meta pode ir além das escolhas (idade e interesses viram sugestões). */
  advantageAudience: boolean;
}

const KEY = /^[A-Za-z0-9_:-]{1,40}$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validIso = (s: string) => ISO.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

function list(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (typeof v === "string" && v.trim()) {
    try {
      const p = JSON.parse(v) as unknown;
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

function locations(v: unknown): CampaignLocation[] {
  const out: CampaignLocation[] = [];
  for (const raw of list(v)) {
    const o = raw as Partial<CampaignLocation>;
    const type = o?.type;
    const key = String(o?.key ?? "");
    const name = String(o?.name ?? "")
      .trim()
      .slice(0, 120);
    if ((type !== "pais" && type !== "estado" && type !== "cidade") || !KEY.test(key) || !name) continue;
    if (type === "pais" && !/^[A-Z]{2}$/.test(key)) continue;
    if (!out.some((l) => l.type === type && l.key === key)) out.push({ type, key, name });
  }
  return out;
}

function interests(v: unknown): CampaignInterest[] {
  const out: CampaignInterest[] = [];
  for (const raw of list(v)) {
    const o = raw as Partial<CampaignInterest>;
    const id = String(o?.id ?? "");
    const name = String(o?.name ?? "")
      .trim()
      .slice(0, 120);
    if (!/^\d{1,25}$/.test(id) || !name) continue;
    if (!out.some((i) => i.id === id)) out.push({ id, name });
  }
  return out;
}

/** Confere o que veio da tela. `today` = data de hoje em São Paulo (AAAA-MM-DD). */
export function parseCampaignPlan(
  input: Record<string, unknown>,
  today: IsoDate,
): { ok: true; value: CampaignPlan } | { ok: false; message: string } {
  const name = String(input.name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CAMPAIGN_LIMITS.name);
  if (name.length < 3) return { ok: false, message: "Dê um nome para a campanha (3 letras ou mais)." };

  const objective = String(input.objective ?? "");
  if (!(objective in CAMPAIGN_OBJECTIVES)) return { ok: false, message: "Escolha o objetivo da campanha." };

  const daily = parseBRL(String(input.dailyBudget ?? ""));
  if (daily === null) return { ok: false, message: "Informe o orçamento diário em reais (ex.: 50,00)." };
  if (daily < CAMPAIGN_LIMITS.minDailyCents)
    return { ok: false, message: "O orçamento diário mínimo é R$ 6,00." };
  if (daily > CAMPAIGN_LIMITS.maxDailyCents)
    return {
      ok: false,
      message: "Orçamento diário acima de R$ 10.000,00. Confira o valor (o limite protege contra erro).",
    };

  const startDate = String(input.startDate ?? "").trim() || today;
  if (!validIso(startDate)) return { ok: false, message: "Data de início inválida." };
  if (startDate < today) return { ok: false, message: "A data de início não pode estar no passado." };
  if (startDate > addDays(today, CAMPAIGN_LIMITS.maxDays))
    return { ok: false, message: "A data de início pode ser no máximo daqui a um ano." };
  const endRaw = String(input.endDate ?? "").trim();
  let endDate: IsoDate | null = null;
  if (endRaw) {
    if (!validIso(endRaw)) return { ok: false, message: "Data de término inválida." };
    if (endRaw < startDate) return { ok: false, message: "O término precisa ser depois do início." };
    if (endRaw > addDays(startDate, CAMPAIGN_LIMITS.maxDays - 1))
      return { ok: false, message: "A campanha pode durar no máximo um ano." };
    endDate = endRaw;
  }

  const locs = locations(input.locations);
  if (!locs.length) return { ok: false, message: "Escolha pelo menos um local (país, estado ou cidade)." };
  if (locs.length > CAMPAIGN_LIMITS.maxLocations)
    return { ok: false, message: `Escolha no máximo ${CAMPAIGN_LIMITS.maxLocations} locais.` };
  if (locs.some((l) => l.type === "pais") && locs.some((l) => l.type !== "pais"))
    return {
      ok: false,
      message: "Use o país inteiro OU estados e cidades (a Meta não aceita o país junto com partes dele).",
    };

  const ageMin = Number(input.ageMin ?? CAMPAIGN_LIMITS.ageMin);
  const ageMax = Number(input.ageMax ?? CAMPAIGN_LIMITS.ageMax);
  if (
    !Number.isInteger(ageMin) ||
    !Number.isInteger(ageMax) ||
    ageMin < CAMPAIGN_LIMITS.ageMin ||
    ageMax > CAMPAIGN_LIMITS.ageMax ||
    ageMin > ageMax
  )
    return { ok: false, message: "Idade entre 18 e 65 anos, com a mínima menor que a máxima." };

  const gender = String(input.gender ?? "TODOS");
  if (!(gender in CAMPAIGN_GENDERS)) return { ok: false, message: "Gênero inválido." };

  const ints = interests(input.interests);
  if (ints.length > CAMPAIGN_LIMITS.maxInterests)
    return { ok: false, message: `Escolha no máximo ${CAMPAIGN_LIMITS.maxInterests} interesses.` };

  const adv = input.advantageAudience;
  return {
    ok: true,
    value: {
      name,
      objective: objective as CampaignObjective,
      dailyBudgetCents: daily,
      startDate,
      endDate,
      locations: locs,
      ageMin,
      ageMax,
      gender: gender as CampaignGender,
      interests: ints,
      advantageAudience: adv === true || adv === "on" || adv === "true",
    },
  };
}

/** Dias de veiculação (com início e fim) ou null quando não há data de término. */
export function campaignDays(plan: Pick<CampaignPlan, "startDate" | "endDate">): number | null {
  if (!plan.endDate) return null;
  const ms = Date.parse(`${plan.endDate}T00:00:00Z`) - Date.parse(`${plan.startDate}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Gasto máximo possível: diário × dias (null = sem término, só o diário vale). */
export function campaignMaxSpend(plan: Pick<CampaignPlan, "dailyBudgetCents" | "startDate" | "endDate">) {
  const days = campaignDays(plan);
  return { dailyCents: plan.dailyBudgetCents, days, totalCents: days ? days * plan.dailyBudgetCents : null };
}

/** Público no formato da Meta (targeting spec). */
export function buildTargeting(plan: CampaignPlan): Record<string, unknown> {
  const countries = plan.locations.filter((l) => l.type === "pais").map((l) => l.key);
  const regions = plan.locations.filter((l) => l.type === "estado").map((l) => ({ key: l.key }));
  const cities = plan.locations.filter((l) => l.type === "cidade").map((l) => ({ key: l.key }));
  const geo: Record<string, unknown> = {
    ...(countries.length ? { countries } : {}),
    ...(regions.length ? { regions } : {}),
    ...(cities.length ? { cities } : {}),
  };
  const t: Record<string, unknown> = {
    geo_locations: geo,
    age_min: plan.ageMin,
    // Com o público Advantage+, a Meta só aceita idade máxima 65 (a escolhida vira sugestão).
    age_max: plan.advantageAudience ? CAMPAIGN_LIMITS.ageMax : plan.ageMax,
    targeting_automation: { advantage_audience: plan.advantageAudience ? 1 : 0 },
  };
  if (plan.gender === "HOMENS") t.genders = [1];
  if (plan.gender === "MULHERES") t.genders = [2];
  if (plan.interests.length)
    t.flexible_spec = [{ interests: plan.interests.map((i) => ({ id: i.id, name: i.name })) }];
  return t;
}

/** Início/fim no horário de Brasília (o Brasil não tem horário de verão desde 2019). */
const brt = (d: IsoDate, time: string) => `${d}T${time}-0300`;

/** Parâmetros de POST /act_x/campaigns. Sempre PAUSED, sem categoria especial. */
export function buildCampaignParams(plan: CampaignPlan): Record<string, string> {
  return {
    name: plan.name,
    objective: CAMPAIGN_OBJECTIVES[plan.objective].meta,
    status: "PAUSED",
    special_ad_categories: "[]",
    buying_type: "AUCTION",
    // Orçamento fica no conjunto; a Meta exige dizer se o conjunto pode dividir orçamento.
    is_adset_budget_sharing_enabled: "false",
  };
}

/** Parâmetros de POST /act_x/adsets. Sempre PAUSED. */
export function buildAdSetParams(
  plan: CampaignPlan,
  campaignId: string,
  pixelId: string | null,
  today: IsoDate,
): Record<string, string> {
  const obj = CAMPAIGN_OBJECTIVES[plan.objective];
  if (obj.pixelEvent && !pixelId) throw new Error("pixel obrigatório para este objetivo");
  return {
    name: `${plan.name} — público`.slice(0, CAMPAIGN_LIMITS.name + 10),
    campaign_id: campaignId,
    status: "PAUSED",
    daily_budget: String(plan.dailyBudgetCents),
    billing_event: "IMPRESSIONS",
    optimization_goal: obj.optimization,
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    targeting: JSON.stringify(buildTargeting(plan)),
    ...(obj.pixelEvent
      ? { promoted_object: JSON.stringify({ pixel_id: pixelId, custom_event_type: obj.pixelEvent }) }
      : {}),
    ...(obj.optimization === "LINK_CLICKS" ? { destination_type: "WEBSITE" } : {}),
    ...(plan.startDate > today ? { start_time: brt(plan.startDate, "00:00:00") } : {}),
    ...(plan.endDate ? { end_time: brt(plan.endDate, "23:59:00") } : {}),
  };
}

/** Resumo do público em uma linha, para a tela e o histórico. */
export function describePlanAudience(plan: CampaignPlan): string {
  const parts = [
    plan.locations.map((l) => l.name).join(", "),
    `${plan.ageMin} a ${plan.ageMax}${plan.ageMax === CAMPAIGN_LIMITS.ageMax ? "+" : ""} anos`,
    CAMPAIGN_GENDERS[plan.gender],
  ];
  if (plan.interests.length) parts.push(`interesses: ${plan.interests.map((i) => i.name).join(", ")}`);
  if (plan.advantageAudience) parts.push("Advantage+ (a Meta pode ampliar)");
  return parts.join(" · ");
}

/** Link do Gerenciador de Anúncios já filtrado na campanha criada. */
export function adsManagerUrl(accountId: string, campaignId: string): string {
  const act = accountId.replace(/^act_/, "");
  return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act}&selected_campaign_ids=${campaignId}`;
}

/** Orçamento digitado (ex.: "50,00") em centavos, para a tela mostrar o gasto máximo. */
export const budgetInputCents = (input: string): Cents | null => parseBRL(input);

/** Rascunho da Nova campanha: o que está na tela, guardado sem conferir regras (nada vai à Meta). */
export interface CampaignDraftData {
  name: string;
  objective: string;
  dailyBudget: string;
  startDate: string;
  endDate: string;
  locations: CampaignLocation[];
  ageMin: string;
  ageMax: string;
  gender: string;
  interests: CampaignInterest[];
  advantageAudience: boolean;
  creativeId: string;
  pageId: string;
  instagramId: string;
  adName: string;
  primaryText: string;
  headline: string;
  description: string;
  link: string;
  callToAction: string;
}

/** Limpa o rascunho vindo da tela: só texto com tamanho limitado, listas no formato certo. */
export function parseCampaignDraft(input: Record<string, unknown>): CampaignDraftData {
  const s = (k: string, max: number) =>
    String(input[k] ?? "")
      .trim()
      .slice(0, max);
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s(k, 10)) ? s(k, 10) : "");
  const id = (k: string) => (/^[0-9A-Za-z_-]{1,64}$/.test(s(k, 64)) ? s(k, 64) : "");
  return {
    name: s("name", CAMPAIGN_LIMITS.name).replace(/\s+/g, " "),
    objective: Object.hasOwn(CAMPAIGN_OBJECTIVES, s("objective", 30)) ? s("objective", 30) : "",
    dailyBudget: s("dailyBudget", 20),
    startDate: date("startDate"),
    endDate: date("endDate"),
    locations: locations(input.locations).slice(0, CAMPAIGN_LIMITS.maxLocations),
    ageMin: /^\d{2}$/.test(s("ageMin", 2)) ? s("ageMin", 2) : "",
    ageMax: /^\d{2}$/.test(s("ageMax", 2)) ? s("ageMax", 2) : "",
    gender: Object.hasOwn(CAMPAIGN_GENDERS, s("gender", 20)) ? s("gender", 20) : "",
    interests: interests(input.interests).slice(0, CAMPAIGN_LIMITS.maxInterests),
    advantageAudience: input.advantageAudience === true,
    creativeId: id("creativeId"),
    pageId: id("pageId"),
    instagramId: id("instagramId"),
    adName: s("adName", 120),
    primaryText: s("primaryText", 2000),
    headline: s("headline", 255),
    description: s("description", 255),
    link: s("link", 1000),
    callToAction: id("callToAction"),
  };
}
