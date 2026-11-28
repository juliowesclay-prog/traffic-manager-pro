import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { DEMO_COMPANY_A, prisma, resetRateLimits, staffLogin } from "./helpers";

/**
 * Criar campanhas na Meta, Etapa 1 — Nova campanha (Meta simulada, DEMO): campanha + conjunto
 * (público, orçamento, datas) + anúncio com criativo aprovado, TUDO PAUSADO. Confere o que "chegou"
 * na Meta simulada, a limpeza quando o anúncio falha, e que o Marketing não acessa a tela.
 */
test.skip(
  process.env.META_PROVIDER !== "simulado" || process.env.CANVA_PROVIDER !== "simulado",
  "precisa de META_PROVIDER=simulado e CANVA_PROVIDER=simulado",
);
test.describe.configure({ mode: "serial" });

const ACCOUNT = "act_1000000000000001";
const DESIGN = "DEMO Post Cartão do Trabalhador";
const FAIL_KEY = "simulado.meta.falhas";
const LOG_KEY = "simulado.meta.anuncios_criados";
let creativeId = "";

async function cleanup() {
  const where = { companyId: DEMO_COMPANY_A, origin: "CANVA" as const };
  await prisma.metaCampaignDraft.deleteMany({ where: { companyId: DEMO_COMPANY_A } });
  await prisma.metaCampaignBuild.deleteMany({ where: { companyId: DEMO_COMPANY_A } });
  await prisma.metaAdSubmission.deleteMany({ where: { creative: where } });
  await prisma.creative.deleteMany({ where });
  await prisma.canvaConnection.deleteMany({ where: { companyId: DEMO_COMPANY_A } });
  await prisma.setting.deleteMany({ where: { key: FAIL_KEY } });
}

type Item = Record<string, unknown> & { tipo: string; id: string };
async function created(): Promise<Item[]> {
  const s = await prisma.setting.findUnique({ where: { key: LOG_KEY } });
  return ((s?.value as { itens?: Item[] } | null)?.itens ?? []) as Item[];
}

test.beforeAll(async () => {
  await cleanup();
  await resetRateLimits();
});
test.afterAll(cleanup);

test("prepara: Meta conectada e criativo aprovado", async ({ page }) => {
  test.setTimeout(120_000);
  await staffLogin(page, "gestor@trafficmanager.test");
  await page.goto("/admin/trafego");
  const connect = page.getByRole("button", { name: "Conectar com a Meta" });
  if (await connect.isVisible()) {
    await connect.click();
    await page.getByRole("button", { name: "Autorizar", exact: true }).click();
  }
  const acc = page.getByTestId(`conta-${ACCOUNT}`);
  if (!(await acc.textContent())?.includes("em uso")) await acc.getByRole("button").click();
  await expect(acc).toContainText("em uso");
  // Passo a passo dos primeiros passos fica na Conexão Meta, com links diretos para a Meta.
  const guide = page.getByTestId("primeiros-passos");
  await expect(guide).toContainText("Página do Facebook ligada à conta");
  await expect(guide.getByRole("link", { name: /Central de Cobranças e Pagamentos/ })).toHaveAttribute(
    "href",
    "https://business.facebook.com/billing_hub/payment_settings?asset_id=1000000000000001",
  );
  await expect(guide).toContainText("/privacidade#exclusao");

  await page.goto("/admin/marketing/canva");
  await page.getByRole("button", { name: "Conectar minha conta do Canva" }).click();
  await expect(page.getByText("Canva conectado.")).toBeVisible();
  const card = page.getByTestId("canva-designs").locator("li", { hasText: DESIGN });
  await card.getByRole("button", { name: "Importar para a biblioteca" }).click();
  await expect(card.getByRole("link", { name: "Abrir na biblioteca" })).toBeVisible({ timeout: 30_000 });
  await card.getByRole("link", { name: "Abrir na biblioteca" }).click();
  await expect(page).toHaveURL(/\/admin\/marketing\/biblioteca\/[0-9a-f-]{36}$/);
  creativeId = page.url().split("/").pop()!;
  await page.getByLabel("Novo status").selectOption("AGUARDANDO_APROVACAO");
  await page.getByRole("button", { name: "Alterar status" }).click();
  await page.getByLabel("Novo status").selectOption("APROVADO");
  await page.getByRole("button", { name: "Alterar status" }).click();
  await expect(page.getByTestId("status-criativo")).toHaveText("Aprovado");
});

async function fillCampaign(page: import("@playwright/test").Page, name: string) {
  const form = page.getByTestId("form-nova-campanha");
  await form.getByLabel("Nome da campanha").fill(name);
  await form.getByText("Tráfego para o site").click();
  const local = form.getByTestId("busca-local");
  await local.getByLabel(/Onde mostrar/).fill("goiania");
  await local.getByRole("button", { name: "Buscar" }).click();
  await local
    .locator("li", { hasText: "Goiânia" })
    .first()
    .getByRole("button", { name: "Adicionar" })
    .click();
  await expect(form.getByRole("button", { name: "Remover Goiânia, Goiás" })).toBeVisible();
  await form.getByLabel("Idade mínima").selectOption("25");
  await form.getByLabel("Idade máxima").selectOption("55");
  const interest = form.getByTestId("busca-interesse");
  await interest.getByLabel(/Interesses/).fill("saude");
  await interest.getByRole("button", { name: "Buscar" }).click();
  await interest.locator("li", { hasText: "Saúde" }).getByRole("button", { name: "Adicionar" }).click();
  await form.getByLabel("Orçamento diário (R$)").fill("50,00");
  await form.getByLabel("Criativo aprovado da biblioteca").selectOption(creativeId);
  await expect(form.getByLabel("Página do Facebook")).toHaveValue("1090000000000001");
  await form.getByLabel("Nome do anúncio").fill(`${name} — anúncio 1`);
  await form.getByLabel("Texto principal").fill("Exames admissionais no mesmo dia. Agende pelo site.");
  await form.getByLabel("Título", { exact: true }).fill("Atendimento rápido");
  await form.getByLabel("Link de destino").fill("https://exemplo.com.br/demo");
  return form;
}

test("Nova campanha: cria campanha, conjunto e anúncio PAUSADOS, com público e orçamento", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await staffLogin(page, "gestor@trafficmanager.test");
  await page.goto("/admin/trafego/campanhas");
  await page.getByRole("link", { name: "Nova campanha" }).first().click();
  await expect(page).toHaveURL(/\/admin\/trafego\/campanhas\/nova$/);
  await expect(page.getByTestId("primeiros-passos-aviso")).toContainText(
    "Primeiros passos na Meta conferidos",
  );

  const form = await fillCampaign(page, "DEMO Exames Goiânia");
  await form.getByRole("button", { name: "Calcular tamanho do público" }).click();
  await expect(page.getByTestId("estimativa")).toContainText("pessoas por mês");
  await expect(page.getByTestId("gasto-maximo")).toContainText("R$ 50,00 por dia, sem data de término");

  // Sem a confirmação, nada é criado.
  await form.getByRole("button", { name: "Criar campanha pausada (DEMO)" }).click();
  await expect(form.getByText(/Confirme que revisou/)).toBeVisible();
  expect(await prisma.metaCampaignBuild.count({ where: { companyId: DEMO_COMPANY_A } })).toBe(0);

  await form.getByLabel(/Revisei público, orçamento/).check();
  await form.getByRole("button", { name: "Criar campanha pausada (DEMO)" }).click();
  await expect(page.getByTestId("campanha-criada")).toContainText("PAUSADA", { timeout: 60_000 });

  const b = await prisma.metaCampaignBuild.findFirstOrThrow({ where: { companyId: DEMO_COMPANY_A } });
  expect(b).toMatchObject({ status: "CRIADA", dailyBudgetCents: 5000, objective: "TRAFEGO", isDemo: true });
  const itens = await created();
  const camp = itens.find((i) => i.id === b.metaCampaignId)!;
  expect(camp).toMatchObject({ tipo: "campanha", status: "PAUSED", objective: "OUTCOME_TRAFFIC" });
  const set = itens.find((i) => i.id === b.metaAdSetId)!;
  expect(set).toMatchObject({
    tipo: "conjunto",
    status: "PAUSED",
    campaign_id: b.metaCampaignId,
    daily_budget: "5000",
    optimization_goal: "LINK_CLICKS",
  });
  expect(JSON.parse(set.targeting as string)).toMatchObject({
    geo_locations: { cities: [{ key: "251126" }] },
    age_min: 25,
    age_max: 55,
    flexible_spec: [{ interests: [{ id: "6003107902433", name: "Saúde" }] }],
  });
  expect(itens.find((i) => i.id === b.metaAdId)).toMatchObject({
    tipo: "anuncio",
    status: "PAUSED",
    adSetId: b.metaAdSetId,
  });
  await expect(page.getByTestId("campanhas-criadas")).toContainText("Criada pausada");
  await expect(page.getByTestId("campanhas-criadas")).toContainText("Goiânia, Goiás");

  const audit = await prisma.auditLog.findFirst({
    where: { action: "traffic.campaign_created", entityId: b.id },
  });
  expect(audit).not.toBeNull();

  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  expect(r.violations).toEqual([]);
});

test("Nova campanha: se o anúncio falha, a campanha criada pela metade é apagada", async ({ page }) => {
  test.setTimeout(120_000);
  // O criativo já foi usado (Enviado para Meta): volta a aprovado para o teste.
  const c = await prisma.creative.findUniqueOrThrow({ where: { id: creativeId } });
  await prisma.creative.update({ where: { id: creativeId }, data: { status: "APROVADO" } });
  expect(c.approvedVersion).not.toBeNull();
  await resetRateLimits();
  await staffLogin(page, "gestor@trafficmanager.test");
  await page.goto("/admin/trafego/campanhas/nova");
  const form = await fillCampaign(page, "DEMO Falha no anúncio");
  // Falha injetada só na hora de enviar a imagem (depois de criar campanha e conjunto).
  await prisma.setting.upsert({
    where: { key: FAIL_KEY },
    create: { key: FAIL_KEY, value: { metodos: ["upload"] } },
    update: { value: { metodos: ["upload"] } },
  });
  await form.getByLabel(/Revisei público, orçamento/).check();
  await form.getByRole("button", { name: "Criar campanha pausada (DEMO)" }).click();
  await expect(form.getByText(/nada foi ativado/)).toBeVisible({ timeout: 60_000 });
  const b = await prisma.metaCampaignBuild.findFirstOrThrow({
    where: { companyId: DEMO_COMPANY_A, name: "DEMO Falha no anúncio" },
  });
  expect(b.status).toBe("FALHOU");
  expect(b.metaCampaignId).not.toBeNull();
  const del = (await created()).find((i) => i.tipo === "situacao" && i.id === b.metaCampaignId);
  expect(del).toMatchObject({ status: "DELETED" });
  await prisma.setting.deleteMany({ where: { key: FAIL_KEY } });
});

test("Nova campanha: salvar rascunho, continuar depois e criar a partir dele", async ({ page }) => {
  test.setTimeout(120_000);
  await prisma.creative.update({ where: { id: creativeId }, data: { status: "APROVADO" } });
  await resetRateLimits();
  await staffLogin(page, "gestor@trafficmanager.test");
  await page.goto("/admin/trafego/campanhas/nova");
  const builds = await prisma.metaCampaignBuild.count({ where: { companyId: DEMO_COMPANY_A } });
  const form = await fillCampaign(page, "DEMO Rascunho Goiânia");

  // Salvar rascunho não pede confirmação e não envia nada à Meta.
  await form.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByTestId("rascunho-salvo")).toBeVisible({ timeout: 30_000 });
  const d = await prisma.metaCampaignDraft.findFirstOrThrow({ where: { companyId: DEMO_COMPANY_A } });
  expect(d.name).toBe("DEMO Rascunho Goiânia");
  expect(await prisma.metaCampaignBuild.count({ where: { companyId: DEMO_COMPANY_A } })).toBe(builds);

  // Volta outro dia: abre o rascunho pela lista e os campos já vêm preenchidos.
  await page.goto("/admin/trafego/campanhas/nova");
  await expect(form.getByLabel("Nome da campanha")).toHaveValue("");
  await page.getByTestId("rascunhos").getByRole("link", { name: "Continuar DEMO Rascunho Goiânia" }).click();
  await expect(page).toHaveURL(new RegExp(`rascunho=${d.id}`));
  await expect(form.getByLabel("Nome da campanha")).toHaveValue("DEMO Rascunho Goiânia");
  await expect(form.getByRole("button", { name: "Remover Goiânia, Goiás" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Remover Saúde" })).toBeVisible();
  await expect(form.getByLabel("Idade mínima")).toHaveValue("25");
  await expect(form.getByLabel("Orçamento diário (R$)")).toHaveValue("50,00");
  await expect(form.getByLabel("Criativo aprovado da biblioteca")).toHaveValue(creativeId);
  await expect(form.getByLabel("Texto principal")).toHaveValue(/Exames admissionais/);
  await expect(form.getByLabel("Link de destino")).toHaveValue("https://exemplo.com.br/demo");

  // Salvar de novo atualiza o mesmo rascunho (não cria outro).
  await form.getByLabel("Título", { exact: true }).fill("Atendimento no mesmo dia");
  await form.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByTestId("rascunho-salvo")).toBeVisible({ timeout: 30_000 });
  expect(await prisma.metaCampaignDraft.count({ where: { companyId: DEMO_COMPANY_A } })).toBe(1);
  await expect(form.getByLabel("Título", { exact: true })).toHaveValue("Atendimento no mesmo dia");

  // Criar a partir do rascunho: campanha pausada e o rascunho sai da lista.
  await form.getByLabel(/Revisei público, orçamento/).check();
  await form.getByRole("button", { name: "Criar campanha pausada (DEMO)" }).click();
  await expect(page.getByTestId("campanha-criada")).toContainText("PAUSADA", { timeout: 60_000 });
  expect(await prisma.metaCampaignDraft.count({ where: { companyId: DEMO_COMPANY_A } })).toBe(0);
  await expect(page.getByTestId("rascunhos")).toHaveCount(0);

  // Apagar um rascunho pela lista.
  await prisma.creative.update({ where: { id: creativeId }, data: { status: "APROVADO" } });
  await page.goto("/admin/trafego/campanhas/nova");
  await form.getByLabel("Nome da campanha").fill("DEMO Para apagar");
  await form.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByTestId("rascunho-salvo")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Apagar rascunho DEMO Para apagar" }).click();
  await expect(page.getByTestId("rascunhos")).toHaveCount(0);
  expect(await prisma.metaCampaignDraft.count({ where: { companyId: DEMO_COMPANY_A } })).toBe(0);
});

test("Nova campanha: orçamento total com dias e horários", async ({ page }) => {
  test.setTimeout(120_000);
  await prisma.creative.update({ where: { id: creativeId }, data: { status: "APROVADO" } });
  await resetRateLimits();
  await staffLogin(page, "gestor@trafficmanager.test");
  await page.goto("/admin/trafego/campanhas/nova");
  const form = await fillCampaign(page, "DEMO Horário comercial");

  // Com orçamento por dia, a tela explica que horários exigem orçamento total.
  await expect(page.getByTestId("horarios-aviso")).toContainText("orçamento total");
  await form.getByRole("radio", { name: /Total da campanha/ }).check();
  await form.getByLabel("Orçamento total (R$)").fill("300,00");
  const start = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const end = new Date(Date.now() + 11 * 86_400_000).toISOString().slice(0, 10);
  await form.getByLabel("Início", { exact: true }).fill(start);
  await form.getByLabel("Término", { exact: true }).fill(end);
  await expect(page.getByTestId("gasto-maximo")).toContainText("R$ 300,00 no total, em 10 dias");

  const h = page.getByTestId("horarios");
  await h.getByLabel(/Rodar só nos dias e horários/).check();
  // Padrão: Seg a Sex. Manhã e tarde.
  await h.getByLabel("Das (faixa 1)").selectOption("8");
  await h.getByLabel("Até (faixa 1)").selectOption("12");
  await h.getByRole("button", { name: /Adicionar faixa/ }).click();
  await h.getByLabel("Das (faixa 2)").selectOption("14");
  await h.getByLabel("Até (faixa 2)").selectOption("18");

  await form.getByLabel(/Revisei público, orçamento/).check();
  await form.getByRole("button", { name: "Criar campanha pausada (DEMO)" }).click();
  await expect(page.getByTestId("campanha-criada")).toContainText("PAUSADA", { timeout: 60_000 });

  const b = await prisma.metaCampaignBuild.findFirstOrThrow({
    where: { companyId: DEMO_COMPANY_A, name: "DEMO Horário comercial" },
  });
  expect(b).toMatchObject({ status: "CRIADA", dailyBudgetCents: null, lifetimeBudgetCents: 30000 });
  const set = (await created()).find((i) => i.id === b.metaAdSetId)!;
  expect(set).toMatchObject({ status: "PAUSED", lifetime_budget: "30000" });
  expect(set.daily_budget).toBeUndefined();
  expect(JSON.parse(set.adset_schedule as string)).toEqual([
    { start_minute: 480, end_minute: 720, days: [1, 2, 3, 4, 5], timezone_type: "USER" },
    { start_minute: 840, end_minute: 1080, days: [1, 2, 3, 4, 5], timezone_type: "USER" },
  ]);
  await expect(page.getByTestId("campanhas-criadas")).toContainText("Seg a Sex, 08h–12h e 14h–18h");
  await expect(page.getByTestId("campanhas-criadas")).toContainText("R$ 300,00 no total");
});

test("Nova campanha: perfil Marketing não acessa", async ({ page }) => {
  await staffLogin(page, "marketing@trafficmanager.test");
  await page.goto("/admin/trafego/campanhas");
  await expect(page.getByRole("link", { name: "Nova campanha" })).toHaveCount(0);
  const res = await page.goto("/admin/trafego/campanhas/nova");
  expect(page.url().endsWith("/admin/trafego/campanhas/nova") && res?.status() === 200).toBe(false);
});
