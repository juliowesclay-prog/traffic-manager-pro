import type { Metadata } from "next";
import Link from "next/link";
import { AI_FEATURES, AI_PLANS, nextMonthStart, type AiFeature } from "@tmp/core";
import { Card } from "@tmp/ui";
import { AdminPageTitle } from "@/components/admin/page-title";
import { creditBalance, recentUsage, usageByFeature } from "@/server/ai-credits";
import { requireCompanyStaff } from "@/server/auth";
import { imageProviderName } from "@/server/marketing/ai-image";
import { transcribeProviderName } from "@/server/marketing/transcribe";

export const metadata: Metadata = { title: "Créditos de IA" };

const fmt = (n: number) => n.toLocaleString("pt-BR");
const when = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const day = (d: Date, timeZone: string) => d.toLocaleDateString("pt-BR", { timeZone });
const label = (f: string) => (f in AI_FEATURES ? AI_FEATURES[f as AiFeature].label : f);

/** Créditos de IA da empresa: a IA vem incluída no plano, com cota mensal e pacotes extras. */
export default async function AiCreditsPage() {
  const { company } = await requireCompanyStaff("traffic:read");
  const [b, byFeature, recent] = await Promise.all([creditBalance(), usageByFeature(), recentUsage(15)]);
  const pct = b.monthly ? Math.min(100, Math.round((b.planUsed / b.monthly) * 100)) : 100;
  const renews = day(nextMonthStart(new Date(), company.timezone), company.timezone);
  const off: Partial<Record<AiFeature, boolean>> = {
    imagem: !imageProviderName(),
    transcricao: !transcribeProviderName(),
  };
  const low = b.available === 0 ? "zero" : pct >= 80 && b.extraLeft === 0 ? "baixo" : null;

  return (
    <>
      <AdminPageTitle
        title="Créditos de IA"
        subtitle={`A inteligência artificial já vem incluída no plano de ${company.name}. Cada uso consome créditos da cota do mês.`}
      />
      <div className="grid gap-6">
        <Card data-testid="creditos-saldo">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-ink">
              Plano {AI_PLANS[b.plan].label} · {fmt(b.monthly)} créditos por mês
            </h2>
            <p className="text-sm text-ink-soft">Renova em {renews}</p>
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-ink" data-testid="creditos-disponiveis">
            {fmt(b.available)}{" "}
            <span className="text-base font-semibold text-ink-soft">créditos disponíveis</span>
          </p>
          <div
            className="mt-3 h-3 w-full overflow-hidden rounded-full bg-canvas"
            role="progressbar"
            aria-label="Cota do mês usada"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div
              className={`h-full rounded-full ${pct >= 90 ? "bg-red" : pct >= 70 ? "bg-amber-500" : "bg-accent"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-ink-soft">
            Cota do mês: {fmt(b.planUsed)} de {fmt(b.monthly)} usados ({pct}%) · Pacotes extras:{" "}
            {fmt(b.extraLeft)} créditos (não vencem)
          </p>
          {low ? (
            <p
              role="status"
              className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900"
              data-testid="creditos-alerta"
            >
              {low === "zero"
                ? `Os créditos acabaram. As funções de IA voltam em ${renews}, quando a cota renova. Se precisar antes, peça um pacote extra ou a troca de plano ao suporte.`
                : "Mais de 80% da cota do mês já foi usada. Se precisar de mais, peça um pacote extra ou a troca de plano ao suporte."}
            </p>
          ) : null}
        </Card>

        <Card data-testid="creditos-tabela">
          <h2 className="font-display text-base font-semibold text-ink">Quanto cada ação usa</h2>
          <table className="mt-3 w-full text-left text-sm">
            <caption className="sr-only">Créditos por ação</caption>
            <thead className="text-ink-soft">
              <tr>
                <th scope="col" className="py-2">
                  Ação
                </th>
                <th scope="col" className="py-2 text-right">
                  Créditos
                </th>
                <th scope="col" className="py-2 text-right">
                  Usos neste mês
                </th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(AI_FEATURES) as AiFeature[]).map((f) => {
                const used = byFeature.find((u) => u.feature === f);
                return (
                  <tr key={f} className="border-t border-line">
                    <td className="py-2">
                      {AI_FEATURES[f].label}
                      {off[f] ? <span className="text-ink-soft"> (em breve)</span> : null}
                    </td>
                    <td className="py-2 text-right">
                      {AI_FEATURES[f].credits} por {AI_FEATURES[f].unit}
                    </td>
                    <td className="py-2 text-right">
                      {used ? `${fmt(used.count)} (${fmt(used.credits)} créditos)` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-ink-soft">
            Se a IA falhar, os créditos voltam automaticamente. Nada é cobrado à parte: a IA está incluída na
            mensalidade.
          </p>
        </Card>

        <Card data-testid="creditos-historico">
          <h2 className="font-display text-base font-semibold text-ink">Últimos usos</h2>
          {recent.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">Nenhum uso de IA ainda.</p>
          ) : (
            <ul className="mt-2 grid gap-1 text-sm">
              {recent.map((u) => (
                <li key={u.id} className="flex flex-wrap justify-between gap-2 border-t border-line py-2">
                  <span>
                    {when(u.createdAt)} · {label(u.feature)}
                  </span>
                  <span className={u.refundedAt ? "text-ink-soft line-through" : "font-semibold"}>
                    {u.refundedAt ? `${u.credits} (devolvidos)` : `−${u.credits}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="font-display text-base font-semibold text-ink">Dúvidas frequentes</h2>
          <div className="mt-2 grid gap-2 text-sm">
            {[
              [
                "Preciso ter conta no ChatGPT ou no Claude?",
                "Não. A IA já está incluída no Traffic Manager Pro e roda na nossa conta. Você não configura nada e não recebe cobrança separada.",
              ],
              [
                "O que acontece quando os créditos acabam?",
                "As funções de IA ficam pausadas até a cota renovar no dia 1º. O restante do sistema continua funcionando normalmente.",
              ],
              [
                "Os créditos que sobram passam para o mês seguinte?",
                "A cota do plano renova todo mês e não acumula. Os pacotes extras não vencem e só são usados depois que a cota do mês acaba.",
              ],
              [
                "Que dados vão para a IA?",
                "Só números dos anúncios e os textos e imagens que você pede para criar. Nenhum dado pessoal de cliente.",
              ],
            ].map(([q, a]) => (
              <details key={q} className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer font-semibold text-ink">{q}</summary>
                <p className="mt-2 text-ink-soft">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-3 text-sm">
            Ver as análises em{" "}
            <Link href="/admin/trafego/ia" className="font-semibold text-accent-text underline">
              IA analista
            </Link>
            .
          </p>
        </Card>
      </div>
    </>
  );
}
