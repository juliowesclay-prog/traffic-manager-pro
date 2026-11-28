import "server-only";
import { createHmac } from "node:crypto";
import {
  metaAuthorizeUrl,
  metaCount,
  metaDecimalToCents,
  metaMinorUnits,
  META_RESULT_TYPES,
  pickAction,
  targetingSummary,
  type MetaAction,
} from "@tmp/core";
import {
  MetaError,
  type MetaAccountInfo,
  type MetaAdsWriter,
  type MetaConversionsSender,
  type MetaGateway,
  type MetaInsightRow,
  type MetaAdsPublisher,
} from "./meta-gateway";

/**
 * Meta Marketing API (graph.facebook.com). Toda chamada com a chave do usuário leva o appsecret_proof
 * (HMAC da chave com o segredo do app): uma chave vazada não funciona fora do nosso servidor.
 * Endereços com chaves e segredos nunca são registrados em log.
 */

const version = () => process.env.META_GRAPH_VERSION || "v24.0";
const appId = () => process.env.META_APP_ID ?? "";
const appSecret = () => process.env.META_APP_SECRET ?? "";
const graph = (path: string) => `https://graph.facebook.com/${version()}${path}`;
const proof = (token: string) => createHmac("sha256", appSecret()).update(token).digest("hex");

function config() {
  if (!/^\d{5,25}$/.test(appId()) || appSecret().length < 24)
    throw new MetaError(
      "A integração com a Meta não está configurada.",
      "META_APP_ID/META_APP_SECRET ausentes",
    );
}

type GraphError = {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    fbtrace_id?: string;
    /** Textos que a Meta escreve PARA o usuário final (seguros para mostrar na tela). */
    error_user_title?: string;
    error_user_msg?: string;
  };
};

async function call<T>(
  method: "GET" | "DELETE" | "POST",
  path: string,
  params: Record<string, string>,
): Promise<T> {
  config();
  // POST leva os parâmetros no corpo (a chave não fica no endereço).
  const qs = new URLSearchParams(params).toString();
  const url = method === "POST" ? graph(path) : `${graph(path)}?${qs}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
      ...(method === "POST"
        ? { body: qs, headers: { "content-type": "application/x-www-form-urlencoded" } }
        : {}),
    });
  } catch (error) {
    throw new MetaError(
      "A Meta não respondeu. Tente de novo em instantes.",
      `${method} ${path}: ${String(error)}`,
    );
  }
  const body = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || body.error) {
    const e = body.error ?? {};
    // A mensagem da Meta não vai para a tela (pode trazer detalhes internos); só código e rastreio.
    const detail = `${method} ${path} → ${res.status} code=${e.code ?? "?"} sub=${e.error_subcode ?? "?"} type=${e.type ?? "?"} trace=${e.fbtrace_id ?? "?"} msg=${String(e.message ?? "").slice(0, 300)}`;
    if (e.code === 190)
      throw new MetaError("A conexão com a Meta venceu ou foi retirada. Conecte de novo.", detail, true);
    if (e.code === 4 || e.code === 17 || e.code === 613)
      throw new MetaError("A Meta limitou as consultas por agora. Tente de novo em alguns minutos.", detail);
    // A Meta às vezes explica o motivo em texto feito para o usuário: esse pode ir para a tela.
    const userMsg = [e.error_user_title, e.error_user_msg]
      .filter((t): t is string => typeof t === "string" && !!t.trim())
      .join(": ")
      .replace(/\s+/g, " ")
      .slice(0, 400);
    throw new MetaError(userMsg ? `A Meta recusou: ${userMsg}` : "A Meta recusou a operação.", detail);
  }
  return body;
}

const withToken = (token: string, extra: Record<string, string> = {}) => ({
  access_token: token,
  appsecret_proof: proof(token),
  ...extra,
});
const expiresFrom = (seconds: unknown) =>
  typeof seconds === "number" && seconds > 0 ? new Date(Date.now() + seconds * 1000) : null;

/** Máximo de páginas por consulta (com limit=200 → 40 mil itens). Passou disso: avisa em vez de cortar. */
const MAX_PAGES = 200;

type Page<T> = { data?: T[]; paging?: { cursors?: { after?: string }; next?: string } };

async function all<T>(token: string, path: string, params: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await call<Page<T>>("GET", path, withToken(token, { ...params, ...(after ? { after } : {}) }));
    out.push(...(r.data ?? []));
    after = r.paging?.next ? r.paging.cursors?.after : undefined;
    if (!after) return out;
  }
  throw new MetaError(
    "A conta tem dados demais para uma sincronização de uma vez.",
    `${path}: paginação excedida`,
  );
}

const date = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
/** Inclui arquivadas (para manter o histórico); excluídas não são consultáveis e viram "encerradas". */
const STATUSES = JSON.stringify([
  "ACTIVE",
  "PAUSED",
  "PENDING_REVIEW",
  "DISAPPROVED",
  "PREAPPROVED",
  "PENDING_BILLING_INFO",
  "CAMPAIGN_PAUSED",
  "ADSET_PAUSED",
  "ARCHIVED",
  "IN_PROCESS",
  "WITH_ISSUES",
]);

const reader: MetaGateway["read"] = {
  async campaigns(token, accountId) {
    const rows = await all<Record<string, string>>(token, `/${accountId}/campaigns`, {
      fields:
        "id,name,objective,status,effective_status,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time",
      effective_status: STATUSES,
      limit: "200",
    });
    return rows.map((c) => ({
      id: c.id!,
      name: c.name ?? c.id!,
      objective: c.objective ?? null,
      status: c.status ?? "UNKNOWN",
      effectiveStatus: c.effective_status ?? c.status ?? "UNKNOWN",
      dailyBudget: metaMinorUnits(c.daily_budget),
      lifetimeBudget: metaMinorUnits(c.lifetime_budget),
      budgetRemaining: metaMinorUnits(c.budget_remaining),
      startTime: date(c.start_time),
      stopTime: date(c.stop_time),
    }));
  },

  async adSets(token, accountId) {
    const rows = await all<Record<string, unknown>>(token, `/${accountId}/adsets`, {
      fields:
        "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,optimization_goal,start_time,end_time,targeting",
      effective_status: STATUSES,
      limit: "200",
    });
    const s = (v: unknown) => (typeof v === "string" ? v : undefined);
    return rows.map((a) => ({
      id: String(a.id),
      campaignId: String(a.campaign_id),
      name: s(a.name) ?? String(a.id),
      status: s(a.status) ?? "UNKNOWN",
      effectiveStatus: s(a.effective_status) ?? "UNKNOWN",
      dailyBudget: metaMinorUnits(a.daily_budget),
      lifetimeBudget: metaMinorUnits(a.lifetime_budget),
      optimizationGoal: s(a.optimization_goal) ?? null,
      targetingSummary: targetingSummary(a.targeting),
      startTime: date(s(a.start_time)),
      endTime: date(s(a.end_time)),
    }));
  },

  async ads(token, accountId) {
    const rows = await all<{
      id: string;
      name?: string;
      adset_id: string;
      campaign_id: string;
      status?: string;
      effective_status?: string;
      creative?: Record<string, string>;
    }>(token, `/${accountId}/ads`, {
      fields:
        "id,name,adset_id,campaign_id,status,effective_status,creative{id,name,title,body,call_to_action_type,object_type,thumbnail_url}",
      effective_status: STATUSES,
      limit: "100",
    });
    return rows.map((a) => ({
      id: a.id,
      adSetId: a.adset_id,
      campaignId: a.campaign_id,
      name: a.name ?? a.id,
      status: a.status ?? "UNKNOWN",
      effectiveStatus: a.effective_status ?? "UNKNOWN",
      creative: a.creative?.id
        ? {
            id: a.creative.id,
            name: a.creative.name ?? null,
            title: a.creative.title ?? null,
            body: a.creative.body ?? null,
            callToAction: a.creative.call_to_action_type ?? null,
            objectType: a.creative.object_type ?? null,
            thumbnailUrl: a.creative.thumbnail_url ?? null,
          }
        : null,
    }));
  },

  async insights(token, accountId, level, since, until) {
    const rows = await all<
      Record<string, unknown> & { actions?: MetaAction[]; action_values?: MetaAction[] }
    >(token, `/${accountId}/insights`, {
      level,
      time_increment: "1",
      time_range: JSON.stringify({ since, until }),
      fields:
        "campaign_id,adset_id,ad_id,spend,impressions,reach,clicks,inline_link_clicks,actions,action_values",
      limit: "500",
    });
    const key = level === "campaign" ? "campaign_id" : level === "adset" ? "adset_id" : "ad_id";
    return rows.map((r): MetaInsightRow => ({
      objectId: String(r[key]),
      date: String(r.date_start),
      spend: metaDecimalToCents(r.spend),
      impressions: metaCount(r.impressions),
      reach: metaCount(r.reach),
      clicks: metaCount(r.clicks),
      linkClicks: metaCount(r.inline_link_clicks),
      landingViews: metaCount(pickAction(r.actions, META_RESULT_TYPES.landingViews)),
      leads: metaCount(pickAction(r.actions, META_RESULT_TYPES.leads)),
      registrations: metaCount(pickAction(r.actions, META_RESULT_TYPES.registrations)),
      conversations: metaCount(pickAction(r.actions, META_RESULT_TYPES.conversations)),
      purchases: metaCount(pickAction(r.actions, META_RESULT_TYPES.purchases)),
      purchaseValue: metaDecimalToCents(pickAction(r.action_values, META_RESULT_TYPES.purchases)),
      actions: (r.actions ?? []).slice(0, 60),
    }));
  },
};

/** Escrita (8.6). Cada chamada muda UM item; quem decide se pode é o serviço de ações. */
const writer: MetaAdsWriter = {
  async get(token, level, id) {
    if (!/^\d{1,30}$/.test(id)) throw new MetaError("Item inválido.", `id=${id}`);
    const fields =
      level === "ad"
        ? "id,name,account_id,status,effective_status"
        : "id,name,account_id,status,effective_status,daily_budget,lifetime_budget";
    const r = await call<Record<string, string>>("GET", `/${id}`, withToken(token, { fields }));
    return {
      id: r.id ?? id,
      accountId: `act_${r.account_id ?? ""}`,
      name: r.name ?? id,
      status: r.status ?? "UNKNOWN",
      effectiveStatus: r.effective_status ?? r.status ?? "UNKNOWN",
      dailyBudget: metaMinorUnits(r.daily_budget),
      lifetimeBudget: metaMinorUnits(r.lifetime_budget),
    };
  },

  async setStatus(token, id, status) {
    if (!/^\d{1,30}$/.test(id)) throw new MetaError("Item inválido.", `id=${id}`);
    const r = await call<{ success?: boolean }>("POST", `/${id}`, withToken(token, { status }));
    if (r.success === false)
      throw new MetaError("A Meta recusou a operação.", `POST /${id} status: success=false`);
  },

  async setDailyBudget(token, id, cents) {
    if (!/^\d{1,30}$/.test(id) || !Number.isInteger(cents) || cents < 100)
      throw new MetaError("Valor inválido.", `id=${id} cents=${cents}`);
    const r = await call<{ success?: boolean }>(
      "POST",
      `/${id}`,
      withToken(token, { daily_budget: String(cents) }),
    );
    if (r.success === false)
      throw new MetaError("A Meta recusou a operação.", `POST /${id} daily_budget: success=false`);
  },
};

/** API de Conversões (8.7): POST /{conjunto de dados}/events, parâmetros no corpo. */
const conversions: MetaConversionsSender = {
  async send(token, datasetId, events, testEventCode) {
    if (!/^\d{8,25}$/.test(datasetId))
      throw new MetaError("Conjunto de dados inválido.", `dataset=${datasetId}`);
    const r = await call<{ events_received?: number }>(
      "POST",
      `/${datasetId}/events`,
      withToken(token, {
        data: JSON.stringify(events),
        ...(testEventCode ? { test_event_code: testEventCode } : {}),
      }),
    );
    return { received: Number(r.events_received ?? 0) };
  },
};

/** Envio de vídeo com o arquivo no corpo (multipart): usado quando o armazenamento é local. */
async function postMultipart<T>(
  path: string,
  token: string,
  fields: Record<string, string>,
  file: { bytes: Uint8Array; filename: string },
) {
  config();
  const form = new FormData();
  for (const [k, v] of Object.entries(withToken(token, fields))) form.append(k, v);
  form.append(
    "source",
    new Blob([file.bytes as Uint8Array<ArrayBuffer>], { type: "video/mp4" }),
    file.filename,
  );
  let res: Response;
  try {
    res = await fetch(graph(path), {
      method: "POST",
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(300_000),
    });
  } catch (error) {
    throw new MetaError(
      "A Meta não respondeu ao envio do vídeo. Tente de novo.",
      `POST ${path}: ${String(error)}`,
    );
  }
  const body = (await res.json().catch(() => ({}))) as T & GraphError;
  if (!res.ok || body.error) {
    const e = body.error ?? {};
    throw new MetaError(
      "A Meta recusou o vídeo.",
      `POST ${path} → ${res.status} code=${e.code ?? "?"} trace=${e.fbtrace_id ?? "?"}`,
      e.code === 190,
    );
  }
  return body;
}

const ACT = /^act_\d{1,25}$/;
const actOk = (accountId: string) => {
  if (!ACT.test(accountId)) throw new MetaError("Conta de anúncios inválida.", accountId);
};

const publisher: MetaAdsPublisher = {
  async pages(token, accountId) {
    actOk(accountId);
    const rows = await all<{ id: string; name?: string; instagram_business_account?: { id?: string } }>(
      token,
      `/${accountId}/promote_pages`,
      { fields: "id,name,instagram_business_account", limit: "100" },
    );
    return rows.map((p) => ({
      id: p.id,
      name: p.name ?? p.id,
      instagramId: p.instagram_business_account?.id ?? null,
    }));
  },

  async uploadImage(token, accountId, bytes, filename) {
    actOk(accountId);
    const name = filename.replace(/[^\w.-]/g, "_").slice(0, 100) || "imagem.png";
    const r = await call<{ images?: Record<string, { hash?: string }> }>(
      "POST",
      `/${accountId}/adimages`,
      withToken(token, { bytes: Buffer.from(bytes).toString("base64"), name }),
    );
    const hash = Object.values(r.images ?? {})[0]?.hash;
    if (!hash) throw new MetaError("A Meta não devolveu a imagem enviada.", "adimages sem hash");
    return hash;
  },

  async uploadVideo(token, accountId, source, name) {
    actOk(accountId);
    const title = name.slice(0, 200);
    const created =
      "url" in source
        ? await call<{ id?: string }>(
            "POST",
            `/${accountId}/advideos`,
            withToken(token, { file_url: source.url, name: title }),
          )
        : await postMultipart<{ id?: string }>(`/${accountId}/advideos`, token, { name: title }, source);
    const videoId = created.id;
    if (!videoId) throw new MetaError("A Meta não devolveu o vídeo enviado.", "advideos sem id");
    // A Meta processa o vídeo antes de aceitá-lo num anúncio: espera até ~3 minutos.
    for (let i = 0; i < 36; i++) {
      const v = await call<{ status?: { video_status?: string }; picture?: string }>(
        "GET",
        `/${videoId}`,
        withToken(token, { fields: "status,picture" }),
      );
      const st = v.status?.video_status;
      if (st === "error")
        throw new MetaError("A Meta não conseguiu processar o vídeo.", `video ${videoId} error`);
      if (st === "ready" && v.picture) return { videoId, thumbnailUrl: v.picture };
      await new Promise((r) => setTimeout(r, 5000));
    }
    throw new MetaError(
      "A Meta ainda está processando o vídeo. Tente enviar de novo em alguns minutos.",
      `video ${videoId} timeout`,
    );
  },

  async createCreative(token, accountId, name, objectStorySpec) {
    actOk(accountId);
    const r = await call<{ id?: string }>(
      "POST",
      `/${accountId}/adcreatives`,
      withToken(token, { name: name.slice(0, 100), object_story_spec: JSON.stringify(objectStorySpec) }),
    );
    if (!r.id) throw new MetaError("A Meta não devolveu o criativo.", "adcreatives sem id");
    return r.id;
  },

  async createPausedAd(token, accountId, input) {
    actOk(accountId);
    if (!/^\d{1,30}$/.test(input.adSetId) || !/^\d{1,30}$/.test(input.creativeId))
      throw new MetaError("Dados do anúncio inválidos.", "ids");
    const r = await call<{ id?: string }>(
      "POST",
      `/${accountId}/ads`,
      withToken(token, {
        name: input.name.slice(0, 120),
        adset_id: input.adSetId,
        creative: JSON.stringify({ creative_id: input.creativeId }),
        // Regra do sistema: anúncio criado aqui SEMPRE nasce pausado.
        status: "PAUSED",
      }),
    );
    if (!r.id) throw new MetaError("A Meta não devolveu o anúncio.", "ads sem id");
    return r.id;
  },

  async searchTargeting(token, kind, query) {
    const q = query.trim().slice(0, 80);
    if (q.length < 2) return [];
    if (kind === "local") {
      const r = await call<{
        data?: { key?: string; name?: string; type?: string; region?: string; country_code?: string }[];
      }>(
        "GET",
        "/search",
        withToken(token, {
          type: "adgeolocation",
          q,
          location_types: JSON.stringify(["region", "city"]),
          country_code: "BR",
          limit: "15",
        }),
      );
      return (r.data ?? [])
        .filter((d) => d.key && d.name && (d.type === "region" || d.type === "city"))
        .map((d) => ({
          type: d.type === "region" ? ("estado" as const) : ("cidade" as const),
          key: String(d.key),
          name: String(d.name),
          detail: d.type === "city" ? (d.region ?? null) : "Estado",
        }));
    }
    const r = await call<{
      data?: { id?: string; name?: string; audience_size_upper_bound?: number; path?: string[] }[];
    }>("GET", "/search", withToken(token, { type: "adinterest", q, limit: "15", locale: "pt_BR" }));
    return (r.data ?? [])
      .filter((d) => d.id && d.name)
      .map((d) => ({
        type: "interesse" as const,
        key: String(d.id),
        name: String(d.name),
        detail: d.audience_size_upper_bound
          ? `até ${metaCount(d.audience_size_upper_bound).toLocaleString("pt-BR")} pessoas`
          : (d.path?.slice(0, -1).join(" › ") ?? null),
      }));
  },

  async estimateAudience(token, accountId, targeting, optimizationGoal) {
    actOk(accountId);
    const r = await call<{
      data?: { estimate_mau_lower_bound?: number; estimate_mau_upper_bound?: number }[];
    }>(
      "GET",
      `/${accountId}/delivery_estimate`,
      withToken(token, {
        targeting_spec: JSON.stringify(targeting),
        optimization_goal: optimizationGoal,
      }),
    );
    const d = r.data?.[0];
    if (!d?.estimate_mau_upper_bound) return null;
    return {
      lower: metaCount(d.estimate_mau_lower_bound ?? 0),
      upper: metaCount(d.estimate_mau_upper_bound),
    };
  },

  async createCampaign(token, accountId, params) {
    actOk(accountId);
    // Regra do sistema: campanha criada aqui SEMPRE nasce pausada.
    const r = await call<{ id?: string }>(
      "POST",
      `/${accountId}/campaigns`,
      withToken(token, { ...params, status: "PAUSED" }),
    );
    if (!r.id) throw new MetaError("A Meta não devolveu a campanha.", "campaigns sem id");
    return r.id;
  },

  async createAdSet(token, accountId, params) {
    actOk(accountId);
    if (!/^\d{1,30}$/.test(params.campaign_id ?? ""))
      throw new MetaError("Campanha inválida.", "adsets sem campaign_id");
    const r = await call<{ id?: string }>(
      "POST",
      `/${accountId}/adsets`,
      withToken(token, { ...params, status: "PAUSED" }),
    );
    if (!r.id) throw new MetaError("A Meta não devolveu o conjunto.", "adsets sem id");
    return r.id;
  },

  async deleteCreatedCampaign(token, campaignId) {
    if (!/^\d{1,30}$/.test(campaignId)) throw new MetaError("Campanha inválida.", `id=${campaignId}`);
    // Só apaga o que ainda está pausado (nunca algo que já esteja veiculando).
    const cur = await call<{ status?: string }>(
      "GET",
      `/${campaignId}`,
      withToken(token, { fields: "status" }),
    );
    if (cur.status !== "PAUSED") throw new MetaError("A campanha não está pausada.", `status=${cur.status}`);
    await call("POST", `/${campaignId}`, withToken(token, { status: "DELETED" }));
  },
};

export const metaGraphGateway: MetaGateway = {
  read: reader,
  write: writer,
  conversions,
  publish: publisher,
  name: "meta",

  authorizeUrl(state, redirectUri) {
    config();
    return metaAuthorizeUrl({
      graphVersion: version(),
      appId: appId(),
      redirectUri,
      state,
      configId: process.env.META_LOGIN_CONFIG_ID || undefined,
    });
  },

  async exchangeCode(code, redirectUri) {
    const short = await call<{ access_token: string }>("GET", "/oauth/access_token", {
      client_id: appId(),
      client_secret: appSecret(),
      redirect_uri: redirectUri,
      code,
    });
    // Chave de longa duração (cerca de 60 dias).
    const long = await call<{ access_token: string; expires_in?: number }>("GET", "/oauth/access_token", {
      grant_type: "fb_exchange_token",
      client_id: appId(),
      client_secret: appSecret(),
      fb_exchange_token: short.access_token,
    });
    return { token: long.access_token, expiresAt: expiresFrom(long.expires_in) };
  },

  async inspectToken(token) {
    const r = await call<{
      data?: { is_valid?: boolean; app_id?: string; scopes?: string[]; expires_at?: number };
    }>("GET", "/debug_token", { input_token: token, access_token: `${appId()}|${appSecret()}` });
    const d = r.data ?? {};
    // A chave precisa ser do NOSSO app (impede trocar por uma chave de outro app).
    const ours = String(d.app_id ?? "") === appId();
    return {
      valid: !!d.is_valid && ours,
      scopes: Array.isArray(d.scopes) ? d.scopes : [],
      expiresAt: d.expires_at && d.expires_at > 0 ? new Date(d.expires_at * 1000) : null,
    };
  },

  async me(token) {
    const r = await call<{ id: string; name?: string }>(
      "GET",
      "/me",
      withToken(token, { fields: "id,name" }),
    );
    return { id: r.id, name: r.name ?? "Usuário da Meta" };
  },

  async adAccounts(token) {
    const out: MetaAccountInfo[] = [];
    let after: string | undefined;
    // Até 500 contas (5 páginas de 100), mais que suficiente para uma empresa.
    for (let page = 0; page < 5; page++) {
      const r = await call<{
        data?: {
          id: string;
          name?: string;
          currency?: string;
          timezone_name?: string;
          account_status?: number;
          business?: { name?: string };
        }[];
        paging?: { cursors?: { after?: string }; next?: string };
      }>(
        "GET",
        "/me/adaccounts",
        withToken(token, {
          fields: "id,name,currency,timezone_name,account_status,business{name}",
          limit: "100",
          ...(after ? { after } : {}),
        }),
      );
      for (const a of r.data ?? [])
        out.push({
          accountId: a.id,
          name: a.name ?? a.id,
          currency: a.currency ?? "BRL",
          timezone: a.timezone_name ?? "America/Sao_Paulo",
          accountStatus: a.account_status ?? 0,
          businessName: a.business?.name ?? null,
        });
      after = r.paging?.next ? r.paging.cursors?.after : undefined;
      if (!after) break;
    }
    return out;
  },

  async revoke(token) {
    await call("DELETE", "/me/permissions", withToken(token));
  },
};
