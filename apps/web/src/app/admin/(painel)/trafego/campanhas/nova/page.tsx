import type { Metadata } from "next";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import {
  adsManagerUrl,
  CAMPAIGN_OBJECTIVES,
  CREATIVE_KIND_LABELS,
  describeSchedule,
  formatBRL,
  type CampaignObjective,
  type CampaignSchedule,
} from "@tmp/core";
import { Button, Card } from "@tmp/ui";
import { missingMetaSteps } from "@/components/admin/meta-setup-guide";
import { AdminPageTitle } from "@/components/admin/page-title";
import { requireCompanyStaff } from "@/server/auth";
import { approvedCreatives } from "@/server/marketing/creatives";
import { sendContext } from "@/server/marketing/meta-send";
import { campaignBuilds, metaReadiness, todaySaoPaulo } from "@/server/traffic/campaign-builder";
import { campaignDraft, campaignDrafts } from "@/server/traffic/campaign-drafts";
import { deleteDraftAction } from "./actions";
import { NewCampaignForm } from "./forms";

export const metadata: Metadata = { title: "Nova campanha" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const when = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const STATUS: Record<string, string> = { CRIANDO: "Criando", CRIADA: "Criada pausada", FALHOU: "Falhou" };
const objectiveLabel = (k: string) => CAMPAIGN_OBJECTIVES[k as CampaignObjective]?.label ?? k;

/** Nova campanha: campanha + conjunto (público, orçamento, datas) + anúncio, tudo PAUSADO. */
export default async function NewCampaignPage({
  searchParams,
}: {
  searchParams: Promise<{ criada?: string; rascunho?: string; salvo?: string }>;
}) {
  await requireCompanyStaff("traffic:approve");
  const sp = await searchParams;
  const [ready, builds, creatives, drafts, draft] = await Promise.all([
    metaReadiness(),
    campaignBuilds(),
    approvedCreatives(),
    campaignDrafts(),
    sp.rascunho ? campaignDraft(sp.rascunho) : Promise.resolve(null),
  ]);
  const missing = missingMetaSteps(ready);
  const created = sp.criada && UUID.test(sp.criada) ? builds.find((b) => b.id === sp.criada) : undefined;
  const canCreate = ready.connected && ready.manage && !!ready.account;
  const ctx = canCreate ? await sendContext() : null;

  return (
    <>
      <AdminPageTitle
        title="Nova campanha"
        subtitle="Monte campanha, público, orçamento e anúncio sem abrir a Meta. Tudo nasce pausado: nada é gasto até alguém publicar."
      />
      <div className="grid gap-6">
        {created?.status === "CRIADA" ? (
          <div
            role="status"
            className="grid gap-2 rounded-2xl bg-saving-50 p-4 text-saving-dark"
            data-testid="campanha-criada"
          >
            <p className="text-lg font-bold">
              Campanha “{created.name}” criada na Meta, PAUSADA. Nada foi gasto.
            </p>
            <p className="text-sm">
              Campanha {created.metaCampaignId} · conjunto {created.metaAdSetId} · anúncio {created.metaAdId}
              {created.isDemo ? " · DEMO (Meta simulada)" : ""}
            </p>
            {!created.isDemo && created.metaCampaignId ? (
              <a
                href={adsManagerUrl(created.accountId, created.metaCampaignId)}
                target="_blank"
                rel="noreferrer"
                className="w-fit font-semibold underline"
              >
                Conferir no Gerenciador de Anúncios
              </a>
            ) : null}
          </div>
        ) : null}

        {draft && sp.salvo ? (
          <p
            role="status"
            className="rounded-2xl bg-saving-50 p-4 font-semibold text-saving-dark"
            data-testid="rascunho-salvo"
          >
            Rascunho salvo. Nada foi enviado à Meta. Continue quando quiser em “Rascunhos salvos”.
          </p>
        ) : null}

        {missing.length ? (
          <p
            role="note"
            className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900"
            data-testid="primeiros-passos-aviso"
          >
            Antes de criar a campanha, falta: {missing.join("; ")}.{" "}
            <Link href="/admin/trafego#primeiros-passos" className="underline">
              Ver o passo a passo em Conexão Meta
            </Link>
          </p>
        ) : (
          <p className="text-sm text-ink-soft" data-testid="primeiros-passos-aviso">
            Primeiros passos na Meta conferidos. Se a Meta recusar algo (pagamento, app, página), veja o{" "}
            <Link href="/admin/trafego#primeiros-passos" className="font-semibold underline">
              passo a passo em Conexão Meta
            </Link>
            .
          </p>
        )}

        {drafts.length ? (
          <Card data-testid="rascunhos">
            <h2 className="font-display text-base font-semibold text-ink">Rascunhos salvos</h2>
            <p className="mt-1 text-sm text-ink-soft">
              Campanhas guardadas sem enviar à Meta. Abra para continuar de onde parou.
            </p>
            <ul className="mt-3 grid gap-2">
              {drafts.map((d) => (
                <li
                  key={d.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 ${
                    draft?.id === d.id ? "border-accent bg-navy-50" : "border-line"
                  }`}
                >
                  <span>
                    <strong>{d.name}</strong>
                    <span className="block text-sm text-ink-soft">
                      Salvo em {when(d.updatedAt)}
                      {draft?.id === d.id ? " · aberto abaixo" : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Link
                      href={`/admin/trafego/campanhas/nova?rascunho=${d.id}`}
                      className="font-semibold underline"
                      aria-label={`Continuar ${d.name}`}
                    >
                      Continuar
                    </Link>
                    <form action={deleteDraftAction}>
                      <input type="hidden" name="rascunho" value={d.id} />
                      <Button type="submit" variant="ghost" aria-label={`Apagar rascunho ${d.name}`}>
                        <Trash2 aria-hidden="true" className="size-4" />
                        Apagar
                      </Button>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card data-testid="nova-campanha">
          {!canCreate || !ctx?.ready ? (
            <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              {ctx && !ctx.ready
                ? ctx.reason
                : "Conecte a Meta (com permissão de gerenciar anúncios) e escolha a conta de anúncios."}{" "}
              <Link href="/admin/trafego" className="underline">
                Abrir Conexão Meta
              </Link>
            </p>
          ) : !creatives.length ? (
            <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              Nenhum criativo aprovado. Aprove uma imagem, carrossel ou vídeo na{" "}
              <Link href="/admin/marketing/biblioteca" className="underline">
                biblioteca do Marketing
              </Link>{" "}
              para usar no anúncio.
            </p>
          ) : (
            <>
              <p className="mb-4 text-sm text-ink-soft">
                Conta de anúncios: <strong>{ctx.account.name}</strong>
                {ctx.demo ? " (Meta simulada — DEMO, nada sai daqui)" : ""}
              </p>
              <NewCampaignForm
                key={draft?.id ?? "nova"}
                draft={draft}
                today={todaySaoPaulo()}
                creatives={creatives.map((c) => ({
                  id: c.id,
                  name: c.name,
                  kind: CREATIVE_KIND_LABELS[c.kind],
                }))}
                pages={ctx.pages.map((p) => ({ id: p.id, name: p.name, instagramId: p.instagramId }))}
                pagesError={ctx.pagesError}
                hasPixel={ready.pixel}
                demo={ctx.demo}
              />
            </>
          )}
        </Card>

        <Card data-testid="campanhas-criadas">
          <h2 className="font-display text-base font-semibold text-ink">Campanhas criadas por aqui</h2>
          {builds.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-ink-soft">
                  <tr>
                    <th className="py-2 pr-3">Quando</th>
                    <th className="py-2 pr-3">Campanha</th>
                    <th className="py-2 pr-3">Público</th>
                    <th className="py-2 pr-3">Orçamento</th>
                    <th className="py-2 pr-3">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {builds.map((b) => (
                    <tr key={b.id} className="border-t border-line align-top">
                      <td className="py-2 pr-3 whitespace-nowrap">{when(b.createdAt)}</td>
                      <td className="py-2 pr-3">
                        <strong>{b.name}</strong>
                        <span className="block text-ink-soft">
                          {objectiveLabel(b.objective)} · criativo {b.creative.name}
                        </span>
                        {b.metaCampaignId ? (
                          <span className="block text-ink-soft">código {b.metaCampaignId}</span>
                        ) : null}
                        {b.isDemo ? <span className="block text-ink-soft">DEMO</span> : null}
                      </td>
                      <td className="py-2 pr-3">{b.audienceSummary}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {b.lifetimeBudgetCents != null
                          ? `${formatBRL(b.lifetimeBudgetCents)} no total`
                          : `${formatBRL(b.dailyBudgetCents ?? 0)}/dia`}
                        <span className="block text-ink-soft">
                          {br(b.startDate)}
                          {b.endDate ? ` a ${br(b.endDate)}` : ", sem término"}
                        </span>
                        {b.schedule ? (
                          <span className="block text-ink-soft">
                            {describeSchedule(b.schedule as unknown as CampaignSchedule)}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3">
                        <strong>{STATUS[b.status] ?? b.status}</strong>
                        {b.error ? <span className="block text-red-dark">{b.error}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-ink-soft">Nenhuma campanha criada por aqui ainda.</p>
          )}
        </Card>
      </div>
    </>
  );
}
