import "server-only";
import {
  AI_FEATURES,
  computeBalance,
  creditCost,
  isAiPlan,
  monthStart,
  NO_CREDITS_MESSAGE,
  splitCharge,
  type AiFeature,
  type CreditBalance,
} from "@tmp/core";
import { prisma as base } from "@tmp/db";
import { audit } from "./audit";
import { prisma } from "./db";
import { currentCompanyId } from "./tenant";

/**
 * Créditos de IA da empresa aberta. Toda IA roda na conta da plataforma; cada ação reserva créditos
 * ANTES de chamar a IA (com trava por empresa, para dois pedidos ao mesmo tempo não passarem do
 * limite) e devolve se a IA falhar.
 */

async function companyInfo(companyId: string) {
  const c = await base.company.findUniqueOrThrow({
    where: { id: companyId },
    select: { aiPlan: true, timezone: true },
  });
  return c;
}

type Db = Pick<typeof prisma, "aiUsage" | "aiCreditGrant">;

async function balanceWith(db: Db, companyId: string, now = new Date()): Promise<CreditBalance> {
  const { aiPlan, timezone } = await companyInfo(companyId);
  const since = monthStart(now, timezone);
  const [month, extra, granted] = await Promise.all([
    db.aiUsage.aggregate({
      where: { refundedAt: null, createdAt: { gte: since } },
      _sum: { fromPlan: true },
    }),
    db.aiUsage.aggregate({ where: { refundedAt: null }, _sum: { fromExtra: true } }),
    db.aiCreditGrant.aggregate({ _sum: { credits: true } }),
  ]);
  return computeBalance({
    plan: aiPlan,
    planUsedThisMonth: month._sum.fromPlan ?? 0,
    extraGranted: granted._sum.credits ?? 0,
    extraUsed: extra._sum.fromExtra ?? 0,
  });
}

export async function creditBalance(now = new Date()): Promise<CreditBalance> {
  return balanceWith(prisma, await currentCompanyId(), now);
}

export type Reservation = { ok: true; usageId: string; credits: number } | { ok: false; message: string };

/** Reserva os créditos de uma ação. Sem saldo, devolve a mensagem de bloqueio. */
export async function reserveCredits(
  userId: string,
  feature: AiFeature,
  qty = 1,
  refId: string | null = null,
): Promise<Reservation> {
  const companyId = await currentCompanyId();
  const credits = creditCost(feature, qty);
  return prisma.$transaction(async (tx) => {
    // Trava por empresa até o fim da transação: pedidos simultâneos esperam a vez.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${"ai-credits:" + companyId}))::text AS ok`;
    const balance = await balanceWith(tx, companyId);
    const split = splitCharge(balance, credits);
    if (!split) return { ok: false as const, message: NO_CREDITS_MESSAGE };
    const row = await tx.aiUsage.create({
      data: { feature, credits, ...split, refId, createdById: userId } as never,
    });
    return { ok: true as const, usageId: row.id, credits };
  });
}

/** Devolve os créditos de uma reserva cuja IA falhou (só uma vez). */
export async function refundCredits(usageId: string) {
  await prisma.aiUsage.updateMany({
    where: { id: usageId, refundedAt: null },
    data: { refundedAt: new Date() },
  });
}

export async function linkCredits(usageId: string, refId: string) {
  await prisma.aiUsage.updateMany({ where: { id: usageId }, data: { refId } });
}

/** Devolve os créditos de uma tarefa (ex.: vídeo) que falhou, achando a reserva pelo refId. */
export async function refundCreditsFor(refId: string) {
  await prisma.aiUsage.updateMany({ where: { refId, refundedAt: null }, data: { refundedAt: new Date() } });
}

export async function recentUsage(take = 20) {
  return prisma.aiUsage.findMany({ orderBy: { createdAt: "desc" }, take });
}

/** Consumo do mês por tipo de ação (para a tela de créditos). */
export async function usageByFeature(now = new Date()) {
  const { timezone } = await companyInfo(await currentCompanyId());
  const rows = await prisma.aiUsage.groupBy({
    by: ["feature"],
    where: { refundedAt: null, createdAt: { gte: monthStart(now, timezone) } },
    _sum: { credits: true },
    _count: true,
  });
  return rows
    .filter((r) => r.feature in AI_FEATURES)
    .map((r) => ({ feature: r.feature as AiFeature, credits: r._sum.credits ?? 0, count: r._count }));
}

export async function grantsList(take = 10) {
  return prisma.aiCreditGrant.findMany({ orderBy: { createdAt: "desc" }, take });
}

// ─── Superadministrador: plano e pacotes extras de uma empresa ─────────────────

export type AdminCreditResult = { ok: true; message: string } | { ok: false; message: string };

export async function setCompanyPlan(
  actorId: string,
  companyId: string,
  plan: string,
): Promise<AdminCreditResult> {
  if (!isAiPlan(plan)) return { ok: false, message: "Plano inválido." };
  const before = await base.company.findUnique({ where: { id: companyId }, select: { aiPlan: true } });
  if (!before) return { ok: false, message: "Empresa não encontrada." };
  await base.company.update({ where: { id: companyId }, data: { aiPlan: plan } });
  await audit({
    actorId,
    action: "company.ai_plan_changed",
    entity: "Company",
    entityId: companyId,
    before: { plano: before.aiPlan },
    after: { plano: plan },
  });
  return { ok: true, message: "Plano de créditos atualizado." };
}

export async function grantExtraCredits(
  actorId: string,
  companyId: string,
  credits: number,
  note: string,
): Promise<AdminCreditResult> {
  if (!Number.isInteger(credits) || credits <= 0 || credits > 100_000)
    return { ok: false, message: "Informe uma quantidade de créditos entre 1 e 100.000." };
  const text = note.trim().slice(0, 200);
  if (text.length < 3) return { ok: false, message: "Descreva o motivo (ex.: pacote vendido, pedido nº)." };
  const company = await base.company.findUnique({ where: { id: companyId }, select: { id: true } });
  if (!company) return { ok: false, message: "Empresa não encontrada." };
  const row = await base.aiCreditGrant.create({
    data: { companyId, credits, note: text, createdById: actorId },
  });
  await audit({
    actorId,
    action: "company.ai_credits_granted",
    entity: "AiCreditGrant",
    entityId: row.id,
    after: { empresa: companyId, creditos: credits, motivo: text },
  });
  return { ok: true, message: `${credits.toLocaleString("pt-BR")} créditos extras lançados.` };
}

/** Saldo de uma empresa qualquer (tela do superadministrador). */
export async function balanceOfCompany(companyId: string, now = new Date()) {
  const { aiPlan, timezone } = await companyInfo(companyId);
  const since = monthStart(now, timezone);
  const [month, extra, granted] = await Promise.all([
    base.aiUsage.aggregate({
      where: { companyId, refundedAt: null, createdAt: { gte: since } },
      _sum: { fromPlan: true },
    }),
    base.aiUsage.aggregate({ where: { companyId, refundedAt: null }, _sum: { fromExtra: true } }),
    base.aiCreditGrant.aggregate({ where: { companyId }, _sum: { credits: true } }),
  ]);
  return computeBalance({
    plan: aiPlan,
    planUsedThisMonth: month._sum.fromPlan ?? 0,
    extraGranted: granted._sum.credits ?? 0,
    extraUsed: extra._sum.fromExtra ?? 0,
  });
}
