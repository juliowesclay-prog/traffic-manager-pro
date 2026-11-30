import { expect, test, type Page } from "@playwright/test";
import { DEMO_COMPANY_A, prisma, resetRateLimits, staffLogin } from "./helpers";

/**
 * Créditos de IA incluídos no plano: saldo e consumo por ação, bloqueio quando acabam, devolução quando
 * a IA falha e pacote extra lançado pelo superadministrador.
 */
test.skip(
  process.env.META_PROVIDER !== "simulado" || process.env.AI_PROVIDER !== "simulado",
  "Créditos: precisa de META_PROVIDER=simulado e AI_PROVIDER=simulado",
);
test.describe.configure({ mode: "serial" });

const ACCOUNT = "act_1000000000000001";
const FAIL_KEY = "simulado.ia.falha";

async function resetCredits(plan = "essencial") {
  await prisma.aiUsage.deleteMany({ where: { companyId: DEMO_COMPANY_A } });
  await prisma.aiCreditGrant.deleteMany({ where: { companyId: DEMO_COMPANY_A } });
  await prisma.company.update({ where: { id: DEMO_COMPANY_A }, data: { aiPlan: plan } });
}

async function useUp(credits: number) {
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: "gestor@trafficmanager.test" } });
  await prisma.aiUsage.create({
    data: {
      companyId: DEMO_COMPANY_A,
      feature: "estudio",
      credits,
      fromPlan: credits,
      fromExtra: 0,
      createdById: admin.id,
    },
  });
}

async function ensureDemoAccount(page: Page) {
  await page.goto("/admin/trafego");
  const inUse = page.getByTestId(`conta-${ACCOUNT}`).getByText("em uso");
  if (!(await inUse.count())) {
    await prisma.metaAdAccount.updateMany({ where: { selected: true }, data: { selected: false } });
    await prisma.metaConnection.updateMany({
      where: { status: "ATIVA" },
      data: { status: "DESCONECTADA", tokenEnc: null, disconnectedAt: new Date() },
    });
    await page.goto("/admin/trafego");
    await page.getByRole("button", { name: "Conectar com a Meta" }).click();
    await page.getByRole("button", { name: "Autorizar", exact: true }).click();
    await page.getByTestId(`conta-${ACCOUNT}`).getByRole("button").click();
    await expect(page.getByTestId(`conta-${ACCOUNT}`)).toContainText("em uso");
  }
  await page.goto("/admin/trafego/campanhas");
  await page.getByRole("button", { name: "Atualizar agora" }).click();
  await expect(page.getByText(/^Atualizado:/)).toBeVisible({ timeout: 60_000 });
}

async function ask(page: Page) {
  await page.goto("/admin/trafego/ia");
  await page.getByLabel("Período analisado").selectOption("30");
  await page.getByRole("button", { name: "Pedir análise" }).click();
}

test.beforeEach(async () => {
  await resetRateLimits();
  await prisma.setting.deleteMany({ where: { key: FAIL_KEY } });
  await prisma.trafficAnalysis.deleteMany({ where: { accountId: ACCOUNT, status: "EXECUTANDO" } });
});
test.afterAll(async () => {
  await prisma.setting.deleteMany({ where: { key: FAIL_KEY } });
  await resetCredits("avancado");
});

test("a análise usa 10 créditos; falha da IA devolve; sem saldo bloqueia", async ({ page }) => {
  test.setTimeout(150_000);
  await resetCredits();
  await staffLogin(page, "gestor@trafficmanager.test");
  await page.goto("/admin/trafego/painel");
  await page.getByRole("link", { name: "Créditos de IA" }).click();
  await expect(page).toHaveURL(/\/admin\/ia$/);
  await expect(page.getByTestId("creditos-saldo")).toContainText("Plano Essencial · 300 créditos por mês");
  await expect(page.getByTestId("creditos-disponiveis")).toContainText("300");
  await expect(page.getByTestId("creditos-tabela")).toContainText("Análise da IA analista");

  await ensureDemoAccount(page);
  await ask(page);
  await expect(page).toHaveURL(/\?analise=[0-9a-f-]{36}$/, { timeout: 60_000 });
  await page.goto("/admin/ia");
  await expect(page.getByTestId("creditos-disponiveis")).toContainText("290");
  await expect(page.getByTestId("creditos-historico")).toContainText("Análise da IA analista");

  // A IA falha: os créditos voltam.
  await prisma.setting.create({ data: { key: FAIL_KEY, value: "erro" } });
  await ask(page);
  await expect(page.getByRole("alert").first()).toContainText("A IA não respondeu", { timeout: 60_000 });
  await page.goto("/admin/ia");
  await expect(page.getByTestId("creditos-disponiveis")).toContainText("290");
  await expect(page.getByTestId("creditos-historico")).toContainText("devolvidos");
  await prisma.setting.deleteMany({ where: { key: FAIL_KEY } });

  // Sem saldo: bloqueia antes de chamar a IA.
  await useUp(285);
  await resetRateLimits();
  const before = await prisma.trafficAnalysis.count({ where: { accountId: ACCOUNT } });
  await ask(page);
  await expect(page.getByText(/Os créditos de IA da empresa acabaram/)).toBeVisible();
  expect(await prisma.trafficAnalysis.count({ where: { accountId: ACCOUNT } })).toBe(before);
  await page.goto("/admin/ia");
  await expect(page.getByTestId("creditos-alerta")).toBeVisible();
});

test("superadministrador lança pacote extra e troca o plano; o consumo usa a cota antes do extra", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await staffLogin(page, "superadmin@trafficmanager.test");
  await page.goto(`/admin/empresas/${DEMO_COMPANY_A}`);
  const card = page.getByTestId("empresa-creditos");
  await expect(card).toContainText("Disponíveis: 5");
  await card.getByLabel("Pacote extra").selectOption("100");
  await card.getByLabel(/Motivo/).fill("Pacote teste DEMO");
  await card.getByRole("button", { name: "Lançar créditos extras" }).click();
  await expect(card.getByText("100 créditos extras lançados.")).toBeVisible();
  await page.reload();
  await expect(card).toContainText("Disponíveis: 105");

  await resetRateLimits();
  await ensureDemoAccount(page);
  await ask(page);
  await expect(page).toHaveURL(/\?analise=[0-9a-f-]{36}$/, { timeout: 60_000 });
  const last = await prisma.aiUsage.findFirstOrThrow({
    where: { companyId: DEMO_COMPANY_A, feature: "analise", refundedAt: null },
    orderBy: { createdAt: "desc" },
  });
  expect(last).toMatchObject({ credits: 10, fromPlan: 5, fromExtra: 5 });
  await page.goto("/admin/ia");
  await expect(page.getByTestId("creditos-saldo")).toContainText("Pacotes extras: 95");

  await page.goto(`/admin/empresas/${DEMO_COMPANY_A}`);
  await card.getByLabel("Plano de créditos de IA").selectOption("profissional");
  await card.getByRole("button", { name: "Salvar plano" }).click();
  await expect(card.getByText("Plano de créditos atualizado.")).toBeVisible();
  await page.goto("/admin/ia");
  await expect(page.getByTestId("creditos-saldo")).toContainText(
    "Plano Profissional · 1.000 créditos por mês",
  );
  const audits = await prisma.auditLog.count({
    where: { action: { in: ["company.ai_credits_granted", "company.ai_plan_changed"] } },
  });
  expect(audits).toBeGreaterThanOrEqual(2);
});
