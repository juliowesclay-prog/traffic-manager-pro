"use client";

import { KeyRound, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { AI_PLANS, EXTRA_PACKS } from "@tmp/core/ai-credits";
import { Button, Field, SelectField } from "@tmp/ui";
import { ResultMessage } from "@/components/forms/result-message";
import { useServerForm } from "@/components/forms/use-server-form";
import type { CompanyResult } from "@/server/company";
import { createCompanyAction, manageCompanyAction } from "./actions";

function Result({ result }: { result?: CompanyResult }) {
  if (!result) return null;
  return (
    <div className="grid gap-3">
      <ResultMessage result={result} />
      {result.ok && result.secret ? (
        <div className="rounded-xl border border-amber-400/70 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="flex items-center gap-2 font-bold">
            <KeyRound aria-hidden="true" className="size-5" /> Chave da API (copie agora — não será mostrada
            de novo):
          </p>
          <p className="mt-2 select-all break-all font-mono text-base font-bold" data-testid="chave-api">
            {result.secret}
          </p>
          <p className="mt-2 text-sm">
            Guarde no cofre do sistema que vai enviar as vendas. Nunca mande por e-mail ou chat.
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function CreateCompanyForm() {
  const [result, action, pending] = useServerForm<CompanyResult>(createCompanyAction);
  return (
    <form onSubmit={action} className="grid gap-5">
      <Result result={result} />
      <Field label="Nome da empresa" name="name" required autoComplete="off" />
      <Button
        type="submit"
        variant="primary"
        disabled={pending}
        icon={<Plus className="size-5" />}
        className="justify-self-start"
      >
        {pending ? "Criando…" : "Cadastrar empresa"}
      </Button>
    </form>
  );
}

/** Um formulário por operação (cada botão faz uma coisa só). */
export function ManageCompanyForm({
  companyId,
  op,
  label,
  children,
  variant = "secondary",
  hidden,
}: {
  companyId: string;
  op: string;
  label: string;
  children?: ReactNode;
  variant?: "primary" | "secondary" | "cta";
  hidden?: Record<string, string>;
}) {
  const [result, action, pending] = useServerForm<CompanyResult>(manageCompanyAction);
  return (
    <form onSubmit={action} className="grid gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="op" value={op} />
      {Object.entries(hidden ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <Result result={result} />
      <Button type="submit" variant={variant} disabled={pending} className="justify-self-start">
        {pending ? "Aguarde…" : label}
      </Button>
    </form>
  );
}

export function GrantAccessForm({ companyId }: { companyId: string }) {
  return (
    <ManageCompanyForm companyId={companyId} op="grant" label="Liberar acesso" variant="primary">
      <Field label="E-mail do usuário" name="email" type="email" required autoComplete="off" />
    </ManageCompanyForm>
  );
}

export function CreateKeyForm({ companyId }: { companyId: string }) {
  return (
    <ManageCompanyForm companyId={companyId} op="key-create" label="Gerar chave" variant="primary">
      <Field label="Nome da integração (ex.: Site, Loja, CRM)" name="name" required autoComplete="off" />
    </ManageCompanyForm>
  );
}

export function AiPlanForm({ companyId, plan }: { companyId: string; plan: string }) {
  return (
    <ManageCompanyForm companyId={companyId} op="ai-plan" label="Salvar plano">
      <SelectField label="Plano de créditos de IA" name="plan" defaultValue={plan}>
        {Object.entries(AI_PLANS).map(([k, v]) => (
          <option key={k} value={k}>
            {v.label} ({v.monthlyCredits.toLocaleString("pt-BR")} créditos/mês)
          </option>
        ))}
      </SelectField>
    </ManageCompanyForm>
  );
}

export function ExtraCreditsForm({ companyId }: { companyId: string }) {
  return (
    <ManageCompanyForm companyId={companyId} op="ai-credits" label="Lançar créditos extras" variant="primary">
      <SelectField label="Pacote extra" name="credits" defaultValue={String(EXTRA_PACKS[1])}>
        {EXTRA_PACKS.map((n) => (
          <option key={n} value={n}>
            {n.toLocaleString("pt-BR")} créditos
          </option>
        ))}
      </SelectField>
      <Field label="Motivo (ex.: pacote vendido, nº do pedido)" name="note" required autoComplete="off" />
    </ManageCompanyForm>
  );
}
