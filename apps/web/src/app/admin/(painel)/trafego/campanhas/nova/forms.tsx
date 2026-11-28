"use client";

import { Plus, Rocket, Save, Search, Users, X } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import {
  CAMPAIGN_BUDGET_TYPES,
  CAMPAIGN_GENDERS,
  CAMPAIGN_LIMITS,
  CAMPAIGN_OBJECTIVES,
  budgetInputCents,
  campaignMaxSpend,
  MAX_SCHEDULE_RANGES,
  WEEKDAYS,
  type CampaignBudgetType,
  type CampaignDraftData,
  type CampaignInterest,
  type CampaignLocation,
} from "@tmp/core/meta-campaign";
import { checkAdPolicy } from "@tmp/core/marketing-ai";
import { META_AD_LIMITS, META_CTAS } from "@tmp/core/meta-publish";
import { Button, Checkbox, Field, SelectField, TextAreaField } from "@tmp/ui";
import { ResultMessage } from "@/components/forms/result-message";
import { useServerForm } from "@/components/forms/use-server-form";
import { createCampaignAction, estimateAction, searchTargetingAction } from "./actions";

type Creative = { id: string; name: string; kind: string };
type Page = { id: string; name: string; instagramId: string | null };
type Option = { type: string; key: string; name: string; detail: string | null };

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const HOURS = Array.from({ length: 25 }, (_, h) => h);
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;
const AGES = Array.from({ length: CAMPAIGN_LIMITS.ageMax - CAMPAIGN_LIMITS.ageMin + 1 }, (_, i) => i + 18);

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4 rounded-xl border border-line p-4 sm:p-5">
      <legend className="px-2 font-display text-base font-semibold text-ink">
        {n}. {title}
      </legend>
      {children}
    </fieldset>
  );
}

/** Busca na Meta (locais ou interesses) com lista de resultados para adicionar. */
function Picker({
  kind,
  label,
  placeholder,
  onPick,
  testId,
}: {
  kind: "local" | "interesse";
  label: string;
  placeholder: string;
  onPick: (o: Option) => void;
  testId: string;
}) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const r = await searchTargetingAction(kind, q);
      if (!r.ok) {
        setMsg(r.message);
        setOptions([]);
        return;
      }
      setOptions(r.options);
      setMsg(r.options.length ? null : "Nada encontrado. Tente outro nome.");
    });
  return (
    <div className="grid gap-2" data-testid={testId}>
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label={label}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              run();
            }
          }}
          placeholder={placeholder}
          className="min-w-56 flex-1"
          required
        />
        <Button type="button" variant="secondary" onClick={run} disabled={pending || q.trim().length < 2}>
          <Search aria-hidden="true" className="size-4" />
          {pending ? "Buscando…" : "Buscar"}
        </Button>
      </div>
      {msg ? <p className="text-sm text-ink-soft">{msg}</p> : null}
      {options.length ? (
        <ul className="grid gap-1 rounded-lg border border-line p-2">
          {options.map((o) => (
            <li key={`${o.type}:${o.key}`} className="flex items-center justify-between gap-2">
              <span className="text-sm">
                <strong>{o.name}</strong>
                {o.detail ? <span className="text-ink-soft"> · {o.detail}</span> : null}
              </span>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  onPick(o);
                  setOptions((cur) => cur.filter((x) => x !== o));
                }}
              >
                <Plus aria-hidden="true" className="size-4" />
                Adicionar
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Chips({
  items,
  onRemove,
}: {
  items: { id: string; label: string }[];
  onRemove: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((i) => (
        <li
          key={i.id}
          className="inline-flex items-center gap-1 rounded-full bg-navy-50 py-1 pr-1 pl-3 text-sm font-semibold"
        >
          {i.label}
          <button
            type="button"
            onClick={() => onRemove(i.id)}
            className="rounded-full p-1 hover:bg-line"
            aria-label={`Remover ${i.label}`}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function NewCampaignForm({
  today,
  creatives,
  pages,
  pagesError,
  hasPixel,
  demo,
  draft,
}: {
  today: string;
  creatives: Creative[];
  pages: Page[];
  pagesError: string | null;
  hasPixel: boolean;
  demo: boolean;
  /** Rascunho aberto para continuar (campos já preenchidos). */
  draft?: { id: string; data: CampaignDraftData } | null;
}) {
  const d = draft?.data;
  const [result, onSubmit, pending] = useServerForm(createCampaignAction);
  const [saving, setSaving] = useState(false);
  const [objective, setObjective] = useState<keyof typeof CAMPAIGN_OBJECTIVES>(
    d?.objective && Object.hasOwn(CAMPAIGN_OBJECTIVES, d.objective)
      ? (d.objective as keyof typeof CAMPAIGN_OBJECTIVES)
      : "TRAFEGO",
  );
  const [locations, setLocations] = useState<CampaignLocation[]>(d?.locations ?? []);
  const [interests, setInterests] = useState<CampaignInterest[]>(d?.interests ?? []);
  const [budget, setBudget] = useState(d?.dailyBudget ?? "");
  // Rascunho antigo: data de início que já passou volta para hoje.
  const [start, setStart] = useState(d?.startDate && d.startDate >= today ? d.startDate : today);
  const [end, setEnd] = useState(d?.endDate ?? "");
  const [budgetType, setBudgetType] = useState<CampaignBudgetType>(d?.budgetType ?? "DIARIO");
  const [scheduleOn, setScheduleOn] = useState(d?.scheduleOn ?? false);
  const [days, setDays] = useState<number[]>(d?.scheduleDays?.length ? d.scheduleDays : [1, 2, 3, 4, 5]);
  const [ranges, setRanges] = useState<{ startHour: number; endHour: number }[]>(
    d?.scheduleRanges?.length ? d.scheduleRanges : [{ startHour: 8, endHour: 18 }],
  );
  const [pageId, setPageId] = useState(
    d?.pageId && pages.some((p) => p.id === d.pageId) ? d.pageId : (pages[0]?.id ?? ""),
  );
  const [text, setText] = useState(d?.primaryText ?? "");
  const [headline, setHeadline] = useState(d?.headline ?? "");
  const [description, setDescription] = useState(d?.description ?? "");
  const [estimate, setEstimate] = useState<string | null>(null);
  const [estimating, startEstimate] = useTransition();
  const page = pages.find((p) => p.id === pageId);
  const policy = checkAdPolicy(text, headline, description);
  const cents = budgetInputCents(budget);
  const spend = cents
    ? budgetType === "TOTAL"
      ? campaignMaxSpend({
          dailyBudgetCents: null,
          lifetimeBudgetCents: cents,
          startDate: start,
          endDate: end || null,
        })
      : campaignMaxSpend({ dailyBudgetCents: cents, startDate: start, endDate: end || null })
    : null;
  const setRange = (i: number, k: "startHour" | "endHour", v: number) =>
    setRanges((cur) => cur.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const needsPixel = !!CAMPAIGN_OBJECTIVES[objective].pixelEvent;

  const addLocation = (o: Option) => {
    const type = o.type === "estado" ? "estado" : o.type === "cidade" ? "cidade" : "pais";
    const name = o.detail && type === "cidade" ? `${o.name}, ${o.detail}` : o.name;
    setLocations((cur) =>
      cur.some((l) => l.type === type && l.key === o.key)
        ? cur
        : [...cur.filter((l) => l.type !== "pais"), { type, key: o.key, name }],
    );
  };

  const runEstimate = (form: HTMLFormElement | null) => {
    if (!form) return;
    const data = new FormData(form);
    startEstimate(async () => {
      const r = await estimateAction(data);
      setEstimate(
        r.ok
          ? `Público estimado: ${r.lower.toLocaleString("pt-BR")} a ${r.upper.toLocaleString("pt-BR")} pessoas por mês.`
          : r.message,
      );
    });
  };

  return (
    <form
      onSubmit={(e) => {
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        setSaving(submitter?.getAttribute("value") === "rascunho");
        onSubmit(e);
      }}
      noValidate
      className="grid gap-6"
      data-testid="form-nova-campanha"
    >
      <ResultMessage result={result} />
      {draft ? <input type="hidden" name="rascunho" value={draft.id} /> : null}
      <input type="hidden" name="locais" value={JSON.stringify(locations)} />
      <input type="hidden" name="interesses" value={JSON.stringify(interests)} />

      <Step n={1} title="Objetivo">
        <Field
          label="Nome da campanha"
          name="nome_campanha"
          required
          defaultValue={d?.name ?? ""}
          maxLength={CAMPAIGN_LIMITS.name}
          placeholder="Ex.: Exames admissionais — Goiânia — dezembro"
        />
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Objetivo da campanha">
          {Object.entries(CAMPAIGN_OBJECTIVES).map(([k, o]) => (
            <label
              key={k}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-navy-50"
            >
              <input
                type="radio"
                name="objetivo"
                value={k}
                checked={objective === k}
                onChange={() => setObjective(k as keyof typeof CAMPAIGN_OBJECTIVES)}
                className="mt-1 size-4 accent-accent"
              />
              <span>
                <span className="block font-semibold">{o.label}</span>
                <span className="block text-sm text-ink-soft">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
        {needsPixel && !hasPixel ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">
            Este objetivo precisa do pixel. Informe o ID do conjunto de dados em Gestor de Tráfego ›
            Conversões, ou use “Tráfego para o site”.
          </p>
        ) : null}
      </Step>

      <Step n={2} title="Público">
        <div className="grid gap-2">
          <Picker
            kind="local"
            label="Onde mostrar (estado ou cidade)"
            placeholder="Ex.: Goiânia"
            onPick={addLocation}
            testId="busca-local"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setLocations([{ type: "pais", key: "BR", name: "Brasil inteiro" }])}
            >
              Usar o Brasil inteiro
            </Button>
          </div>
          <Chips
            items={locations.map((l) => ({ id: `${l.type}:${l.key}`, label: l.name }))}
            onRemove={(id) => setLocations((cur) => cur.filter((l) => `${l.type}:${l.key}` !== id))}
          />
          {!locations.length ? <p className="text-sm text-ink-soft">Nenhum local escolhido ainda.</p> : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label="Idade mínima" name="idade_min" defaultValue={d?.ageMin || "18"}>
            {AGES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </SelectField>
          <SelectField label="Idade máxima" name="idade_max" defaultValue={d?.ageMax || "65"}>
            {AGES.map((a) => (
              <option key={a} value={a}>
                {a === 65 ? "65 ou mais" : a}
              </option>
            ))}
          </SelectField>
          <SelectField label="Gênero" name="genero" defaultValue={d?.gender || "TODOS"}>
            {Object.entries(CAMPAIGN_GENDERS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </SelectField>
        </div>
        <div className="grid gap-2">
          <Picker
            kind="interesse"
            label="Interesses (opcional: deixe vazio para público amplo)"
            placeholder="Ex.: Saúde, Recursos humanos"
            onPick={(o) =>
              setInterests((cur) =>
                cur.some((i) => i.id === o.key) || cur.length >= CAMPAIGN_LIMITS.maxInterests
                  ? cur
                  : [...cur, { id: o.key, name: o.name }],
              )
            }
            testId="busca-interesse"
          />
          <Chips
            items={interests.map((i) => ({ id: i.id, label: i.name }))}
            onRemove={(id) => setInterests((cur) => cur.filter((i) => i.id !== id))}
          />
        </div>
        <Checkbox
          name="advantage"
          defaultChecked={d?.advantageAudience ?? false}
          label="Público Advantage+: deixar a Meta ampliar o público quando achar pessoas com mais chance de resultado (idade e interesses viram sugestões)."
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            disabled={estimating || !locations.length}
            onClick={(e) => runEstimate(e.currentTarget.form)}
          >
            <Users aria-hidden="true" className="size-4" />
            {estimating ? "Calculando…" : "Calcular tamanho do público"}
          </Button>
          {estimate ? (
            <p className="text-sm font-semibold" role="status" data-testid="estimativa">
              {estimate}
            </p>
          ) : null}
        </div>
      </Step>

      <Step n={3} title="Orçamento, datas e horários">
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de orçamento">
          {(Object.keys(CAMPAIGN_BUDGET_TYPES) as CampaignBudgetType[]).map((k) => (
            <label
              key={k}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-[:checked]:border-accent has-[:checked]:bg-navy-50"
            >
              <input
                type="radio"
                name="tipo_orcamento"
                value={k}
                checked={budgetType === k}
                onChange={() => setBudgetType(k)}
                className="mt-1 size-4 accent-accent"
              />
              <span>
                <span className="block font-semibold">{CAMPAIGN_BUDGET_TYPES[k]}</span>
                <span className="block text-sm text-ink-soft">
                  {k === "DIARIO"
                    ? "Valor fixo por dia. Roda o dia todo, todos os dias."
                    : "Um valor para a campanha inteira. Exige término e permite escolher dias e horários."}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label={budgetType === "TOTAL" ? "Orçamento total (R$)" : "Orçamento diário (R$)"}
            name="orcamento"
            required
            inputMode="decimal"
            placeholder={budgetType === "TOTAL" ? "500,00" : "50,00"}
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            hint={budgetType === "TOTAL" ? "Mínimo R$ 6,00 por dia de campanha." : "Mínimo R$ 6,00."}
          />
          <Field
            label="Início"
            name="inicio"
            type="date"
            required
            min={today}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
          <Field
            label="Término"
            name="fim"
            type="date"
            min={start}
            required={budgetType === "TOTAL"}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            hint={
              budgetType === "TOTAL"
                ? "Obrigatório com orçamento total."
                : "Sem término: roda até alguém pausar."
            }
          />
        </div>

        <div className="grid gap-3 rounded-lg border border-line p-3" data-testid="horarios">
          <p className="font-semibold">Dias e horários em que a campanha roda</p>
          {budgetType === "TOTAL" ? (
            <>
              <Checkbox
                name="programar"
                label="Rodar só nos dias e horários escolhidos (fora deles, o anúncio não aparece)"
                checked={scheduleOn}
                onChange={(e) => setScheduleOn(e.target.checked)}
              />
              {scheduleOn ? (
                <>
                  <input type="hidden" name="faixas" value={JSON.stringify(ranges)} />
                  <fieldset className="grid gap-2">
                    <legend className="text-sm font-semibold">Dias da semana</legend>
                    <div className="flex flex-wrap gap-2">
                      {WEEKDAYS.map((w, i) => (
                        <label
                          key={w}
                          className="flex cursor-pointer items-center gap-2 rounded-full border border-line px-3 py-1 text-sm has-[:checked]:border-accent has-[:checked]:bg-navy-50"
                        >
                          <input
                            type="checkbox"
                            name="dias"
                            value={i}
                            checked={days.includes(i)}
                            onChange={(e) =>
                              setDays((cur) =>
                                e.target.checked
                                  ? [...cur, i].sort((a, b) => a - b)
                                  : cur.filter((x) => x !== i),
                              )
                            }
                            className="size-4 accent-accent"
                          />
                          {w}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="grid gap-2">
                    <p className="text-sm font-semibold">Faixas de horário (horário de quem vê o anúncio)</p>
                    {ranges.map((r, i) => (
                      <div key={i} className="flex flex-wrap items-end gap-2">
                        <SelectField
                          label={`Das (faixa ${i + 1})`}
                          value={String(r.startHour)}
                          onChange={(e) => setRange(i, "startHour", Number(e.target.value))}
                        >
                          {HOURS.slice(0, 24).map((h) => (
                            <option key={h} value={h}>
                              {hourLabel(h)}
                            </option>
                          ))}
                        </SelectField>
                        <SelectField
                          label={`Até (faixa ${i + 1})`}
                          value={String(r.endHour)}
                          onChange={(e) => setRange(i, "endHour", Number(e.target.value))}
                        >
                          {HOURS.slice(1).map((h) => (
                            <option key={h} value={h}>
                              {h === 24 ? "24:00 (meia-noite)" : hourLabel(h)}
                            </option>
                          ))}
                        </SelectField>
                        {ranges.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setRanges((cur) => cur.filter((_, j) => j !== i))}
                            aria-label={`Remover faixa ${i + 1}`}
                          >
                            <X aria-hidden="true" className="size-4" />
                            Remover
                          </Button>
                        ) : null}
                      </div>
                    ))}
                    {ranges.length < MAX_SCHEDULE_RANGES ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="w-fit"
                        onClick={() =>
                          setRanges((cur) => [
                            ...cur,
                            {
                              startHour: Math.min(cur.at(-1)!.endHour, 23),
                              endHour: Math.min(cur.at(-1)!.endHour + 4, 24),
                            },
                          ])
                        }
                      >
                        <Plus aria-hidden="true" className="size-4" />
                        Adicionar faixa (ex.: manhã e tarde)
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-sm text-ink-soft">Sem marcar: roda todos os dias, o dia inteiro.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-soft" data-testid="horarios-aviso">
              Com orçamento por dia, a campanha roda o dia inteiro. Para escolher dias e horários, use{" "}
              <strong>Total da campanha</strong>: é uma regra da Meta, que só aceita programação de horários
              com orçamento total.
            </p>
          )}
        </div>

        <p className="rounded-lg bg-navy-50 p-3 text-sm" data-testid="gasto-maximo">
          {spend
            ? budgetType === "TOTAL"
              ? spend.days
                ? `Gasto máximo quando for publicada: ${brl(spend.totalCents ?? 0)} no total, em ${spend.days} dias (média de ${brl(spend.dailyCents)} por dia).`
                : "Informe o término para ver o gasto máximo."
              : spend.totalCents
                ? `Gasto máximo quando for publicada: ${brl(spend.dailyCents)} por dia × ${spend.days} dias = ${brl(spend.totalCents)}.`
                : `Gasto máximo quando for publicada: ${brl(spend.dailyCents)} por dia, sem data de término.`
            : "Informe o orçamento para ver o gasto máximo."}{" "}
          Agora nada é gasto: a campanha nasce pausada.
        </p>
      </Step>

      <Step n={4} title="Anúncio">
        <SelectField
          label="Criativo aprovado da biblioteca"
          name="criativo"
          required
          defaultValue={d?.creativeId && creatives.some((c) => c.id === d.creativeId) ? d.creativeId : ""}
        >
          <option value="" disabled>
            Escolha…
          </option>
          {creatives.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.kind})
            </option>
          ))}
        </SelectField>
        {pages.length ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Página do Facebook"
              name="pagina"
              value={pageId}
              onChange={(e) => setPageId(e.target.value)}
            >
              {pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Instagram"
              name="instagram"
              key={pageId}
              defaultValue={
                d?.instagramId && d.instagramId === page?.instagramId
                  ? d.instagramId
                  : (page?.instagramId ?? "")
              }
            >
              <option value="">Usar a página do Facebook</option>
              {page?.instagramId ? <option value={page.instagramId}>{page.instagramId}</option> : null}
            </SelectField>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="ID da página do Facebook"
              name="pagina"
              required
              inputMode="numeric"
              defaultValue={d?.pageId ?? ""}
              hint={pagesError ?? "A Meta não listou páginas para esta conta."}
            />
            <Field
              label="ID da conta do Instagram"
              name="instagram"
              inputMode="numeric"
              defaultValue={d?.instagramId ?? ""}
            />
          </div>
        )}
        <Field
          label="Nome do anúncio"
          name="nome_anuncio"
          required
          maxLength={META_AD_LIMITS.name}
          defaultValue={d?.adName ?? ""}
        />
        <TextAreaField
          label="Texto principal"
          name="texto"
          required
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={META_AD_LIMITS.primaryText}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Título"
            name="titulo"
            required
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            maxLength={META_AD_LIMITS.headline}
          />
          <Field
            label="Descrição"
            name="descricao"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={META_AD_LIMITS.description}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Link de destino"
            name="link"
            required
            type="url"
            placeholder="https://"
            defaultValue={d?.link ?? ""}
          />
          <SelectField
            label="Chamada para ação (botão)"
            name="cta"
            defaultValue={
              d?.callToAction && Object.hasOwn(META_CTAS, d.callToAction) ? d.callToAction : "LEARN_MORE"
            }
          >
            {Object.entries(META_CTAS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </SelectField>
        </div>
        {policy.length ? (
          <div className="rounded-lg border border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">Atenção às políticas de anúncios da Meta:</p>
            <ul className="mt-1 list-disc pl-5">
              {policy.map((p) => (
                <li key={p.motivo}>{p.motivo}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </Step>

      <Checkbox
        name="confirmo"
        label="Revisei público, orçamento, texto e imagem, e as políticas de anúncios da Meta. Entendo que campanha, conjunto e anúncio serão criados PAUSADOS."
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" name="acao" value="criar" disabled={pending}>
          <Rocket aria-hidden="true" className="size-4" />
          {pending && !saving
            ? "Criando na Meta…"
            : demo
              ? "Criar campanha pausada (DEMO)"
              : "Criar campanha pausada na Meta"}
        </Button>
        <Button type="submit" name="acao" value="rascunho" variant="secondary" disabled={pending}>
          <Save aria-hidden="true" className="size-4" />
          {pending && saving ? "Salvando…" : "Salvar rascunho"}
        </Button>
        <p className="text-sm text-ink-soft">
          O rascunho fica guardado aqui no sistema. Nada vai para a Meta.
        </p>
      </div>
    </form>
  );
}
