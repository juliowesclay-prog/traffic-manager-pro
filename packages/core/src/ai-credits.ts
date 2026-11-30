/**
 * Créditos de IA incluídos na mensalidade. Toda IA roda na conta de desenvolvedor da plataforma;
 * cada empresa tem uma cota mensal de créditos conforme o plano, mais pacotes extras (que não vencem).
 *
 * Referência de custo: 1 crédito ≈ US$ 0,01 de custo de IA para a plataforma (com folga).
 */

export const AI_FEATURES = {
  analise: { label: "Análise da IA analista", credits: 10, unit: "análise" },
  estudio: { label: "Textos do Estúdio IA", credits: 10, unit: "pedido" },
  estudio_ajuste: { label: "Ajuste de texto no Estúdio IA", credits: 4, unit: "ajuste" },
  imagem: { label: "Foto gerada por IA", credits: 10, unit: "imagem" },
  transcricao: { label: "Legendas automáticas (transcrição)", credits: 1, unit: "minuto de vídeo" },
  video: { label: "Edição de vídeo", credits: 2, unit: "formato gerado" },
} as const;
export type AiFeature = keyof typeof AI_FEATURES;

export const AI_PLANS = {
  essencial: { label: "Essencial", monthlyCredits: 300 },
  profissional: { label: "Profissional", monthlyCredits: 1000 },
  avancado: { label: "Avançado", monthlyCredits: 3000 },
} as const;
export type AiPlan = keyof typeof AI_PLANS;
export const DEFAULT_AI_PLAN: AiPlan = "essencial";

/** Pacotes extras que o superadministrador pode lançar (venda feita fora do sistema por enquanto). */
export const EXTRA_PACKS = [100, 500, 1000, 3000] as const;

export function isAiPlan(v: string): v is AiPlan {
  return v in AI_PLANS;
}

/** Créditos de uma ação. `qty` = minutos (transcrição) ou formatos (vídeo); arredonda para cima. */
export function creditCost(feature: AiFeature, qty = 1): number {
  const n = Math.max(1, Math.ceil(Number.isFinite(qty) ? qty : 1));
  return AI_FEATURES[feature].credits * n;
}

/** Minutos cobrados de um vídeo (mínimo 1). */
export const videoMinutes = (durationMs: number | null | undefined) =>
  Math.max(1, Math.ceil((durationMs ?? 0) / 60_000));

/** Início do mês corrente no fuso da empresa (padrão São Paulo), como instante UTC. */
export function monthStart(now: Date, timeZone = "America/Sao_Paulo"): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === "year")!.value);
  const m = Number(parts.find((p) => p.type === "month")!.value);
  // Meia-noite local do dia 1: acha o deslocamento do fuso nesse instante.
  const guess = new Date(Date.UTC(y, m - 1, 1, 12));
  const local = new Date(guess.toLocaleString("en-US", { timeZone }));
  const offsetMs = local.getTime() - guess.getTime();
  return new Date(Date.UTC(y, m - 1, 1) - offsetMs);
}

/** Primeiro dia do mês seguinte (quando a cota renova). */
export function nextMonthStart(now: Date, timeZone = "America/Sao_Paulo"): Date {
  const start = monthStart(now, timeZone);
  return monthStart(new Date(start.getTime() + 32 * 86_400_000), timeZone);
}

export interface CreditBalance {
  plan: AiPlan;
  monthly: number;
  /** Créditos do plano usados neste mês. */
  planUsed: number;
  planLeft: number;
  /** Pacotes extras: total comprado menos o já usado (não vencem). */
  extraLeft: number;
  available: number;
}

export function computeBalance(input: {
  plan: string;
  planUsedThisMonth: number;
  extraGranted: number;
  extraUsed: number;
}): CreditBalance {
  const plan = isAiPlan(input.plan) ? input.plan : DEFAULT_AI_PLAN;
  const monthly = AI_PLANS[plan].monthlyCredits;
  const planUsed = Math.max(0, input.planUsedThisMonth);
  const planLeft = Math.max(0, monthly - planUsed);
  const extraLeft = Math.max(0, input.extraGranted - input.extraUsed);
  return { plan, monthly, planUsed, planLeft, extraLeft, available: planLeft + extraLeft };
}

/** Divide um consumo entre a cota do mês (primeiro) e os pacotes extras. null = sem saldo. */
export function splitCharge(
  balance: CreditBalance,
  credits: number,
): { fromPlan: number; fromExtra: number } | null {
  if (credits <= 0 || credits > balance.available) return null;
  const fromPlan = Math.min(credits, balance.planLeft);
  return { fromPlan, fromExtra: credits - fromPlan };
}

export const NO_CREDITS_MESSAGE =
  "Os créditos de IA da empresa acabaram. A cota do plano renova no dia 1º; se precisar antes, peça um pacote extra ao suporte.";
