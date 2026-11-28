import { describe, expect, it } from "vitest";
import {
  adsManagerUrl,
  buildAdSetParams,
  buildCampaignParams,
  buildTargeting,
  campaignMaxSpend,
  describeSchedule,
  parseCampaignDraft,
  parseCampaignPlan,
  type CampaignPlan,
} from "./meta-campaign";

const TODAY = "2026-11-28";
const base = {
  name: "Exames admissionais — Goiânia",
  objective: "TRAFEGO",
  dailyBudget: "50,00",
  startDate: "",
  endDate: "",
  locations: JSON.stringify([{ type: "cidade", key: "2511263", name: "Goiânia, GO" }]),
  ageMin: "25",
  ageMax: "55",
  gender: "TODOS",
  interests: JSON.stringify([{ id: "6003107902433", name: "Saúde" }]),
};
const plan = (over: Record<string, unknown> = {}) => {
  const r = parseCampaignPlan({ ...base, ...over }, TODAY);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

describe("parseCampaignPlan", () => {
  it("aceita um plano completo e começa hoje quando não há data", () => {
    const p = plan();
    expect(p.dailyBudgetCents).toBe(5000);
    expect(p.startDate).toBe(TODAY);
    expect(p.endDate).toBeNull();
    expect(p.locations).toHaveLength(1);
    expect(p.interests[0]!.name).toBe("Saúde");
    expect(p.advantageAudience).toBe(false);
  });

  it.each([
    [{ name: "x" }, "nome"],
    [{ objective: "QUALQUER" }, "objetivo"],
    [{ dailyBudget: "abc" }, "orçamento"],
    [{ dailyBudget: "5,00" }, "mínimo"],
    [{ dailyBudget: "10.000,01" }, "10.000"],
    [{ startDate: "2026-11-27" }, "passado"],
    [{ startDate: "2026-12-10", endDate: "2026-12-01" }, "depois"],
    [{ startDate: "2026-02-30" }, "inválida"],
    [{ locations: "[]" }, "local"],
    [{ ageMin: "40", ageMax: "30" }, "Idade"],
    [{ ageMin: "16" }, "Idade"],
    [{ gender: "X" }, "Gênero"],
  ])("recusa %o", (over, word) => {
    const r = parseCampaignPlan({ ...base, ...over }, TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain(word);
  });

  it("não aceita o país junto com cidades e ignora locais malformados", () => {
    const r = parseCampaignPlan(
      {
        ...base,
        locations: JSON.stringify([
          { type: "pais", key: "BR", name: "Brasil" },
          { type: "cidade", key: "2511263", name: "Goiânia" },
        ]),
      },
      TODAY,
    );
    expect(r.ok).toBe(false);
    const p = plan({
      locations: JSON.stringify([
        { type: "pais", key: "BR", name: "Brasil" },
        { type: "pais", key: "BR", name: "Brasil" },
        { type: "planeta", key: "1", name: "Terra" },
        { type: "estado", key: "x y", name: "ruim" },
      ]),
    });
    expect(p.locations).toEqual([{ type: "pais", key: "BR", name: "Brasil" }]);
  });

  it("calcula o gasto máximo com término", () => {
    const p = plan({ startDate: "2026-12-01", endDate: "2026-12-10" });
    expect(campaignMaxSpend(p)).toEqual({ dailyCents: 5000, days: 10, totalCents: 50000 });
    expect(campaignMaxSpend(plan()).totalCents).toBeNull();
  });
});

describe("parâmetros enviados à Meta", () => {
  it("campanha e conjunto sempre pausados", () => {
    const p = plan();
    expect(buildCampaignParams(p)).toMatchObject({ status: "PAUSED", objective: "OUTCOME_TRAFFIC" });
    const s = buildAdSetParams(p, "120000000000001", null, TODAY);
    expect(s).toMatchObject({
      status: "PAUSED",
      daily_budget: "5000",
      optimization_goal: "LINK_CLICKS",
      campaign_id: "120000000000001",
    });
    expect(s.start_time).toBeUndefined();
  });

  it("cadastros e vendas exigem pixel", () => {
    const p = plan({ objective: "CADASTROS" });
    expect(() => buildAdSetParams(p, "1", null, TODAY)).toThrow();
    const s = buildAdSetParams(p, "1", "123456789012", TODAY);
    expect(JSON.parse(s.promoted_object!)).toEqual({ pixel_id: "123456789012", custom_event_type: "LEAD" });
  });

  it("datas no horário de Brasília", () => {
    const s = buildAdSetParams(plan({ startDate: "2026-12-01", endDate: "2026-12-10" }), "1", null, TODAY);
    expect(s.start_time).toBe("2026-12-01T00:00:00-0300");
    expect(s.end_time).toBe("2026-12-10T23:59:00-0300");
  });

  it("público: cidades, idade, gênero, interesses e Advantage+", () => {
    const t = buildTargeting(plan({ gender: "MULHERES" }));
    expect(t).toMatchObject({
      geo_locations: { cities: [{ key: "2511263" }] },
      age_min: 25,
      age_max: 55,
      genders: [2],
      targeting_automation: { advantage_audience: 0 },
    });
    const adv: CampaignPlan = plan({ advantageAudience: "on" });
    expect(buildTargeting(adv)).toMatchObject({
      age_max: 65,
      targeting_automation: { advantage_audience: 1 },
    });
  });

  it("link do Gerenciador", () => {
    expect(adsManagerUrl("act_123", "999")).toContain("act=123&selected_campaign_ids=999");
  });
});

describe("parseCampaignDraft", () => {
  it("guarda o que está na tela, mesmo incompleto", () => {
    const d = parseCampaignDraft({
      name: "  Exames   Goiânia ",
      objective: "TRAFEGO",
      dailyBudget: "50,00",
      startDate: "2026-12-01",
      locations: JSON.stringify([{ type: "cidade", key: "251126", name: "Goiânia, Goiás" }]),
      interests: [{ id: "6003107902433", name: "Saúde" }],
      advantageAudience: true,
      primaryText: "Agende já",
    });
    expect(d).toMatchObject({
      name: "Exames Goiânia",
      objective: "TRAFEGO",
      dailyBudget: "50,00",
      startDate: "2026-12-01",
      endDate: "",
      advantageAudience: true,
      primaryText: "Agende já",
      creativeId: "",
    });
    expect(d.locations).toEqual([{ type: "cidade", key: "251126", name: "Goiânia, Goiás" }]);
    expect(d.interests).toEqual([{ id: "6003107902433", name: "Saúde" }]);
  });

  it("descarta valores fora do formato", () => {
    const d = parseCampaignDraft({
      objective: "constructor",
      gender: "toString",
      startDate: "amanhã",
      ageMin: "abc",
      creativeId: "../x",
      locations: "não é json",
      advantageAudience: "on",
    });
    expect(d).toMatchObject({ objective: "", gender: "", startDate: "", ageMin: "", creativeId: "" });
    expect(d.locations).toEqual([]);
    expect(d.advantageAudience).toBe(false);
  });
});

describe("orçamento total e horários", () => {
  const sched = {
    budgetType: "TOTAL",
    dailyBudget: "300,00",
    startDate: "2026-12-01",
    endDate: "2026-12-10",
    scheduleOn: "on",
    scheduleDays: ["1", "2", "3", "4", "5"],
    scheduleRanges: JSON.stringify([
      { startHour: 14, endHour: 18 },
      { startHour: 8, endHour: 12 },
    ]),
  };

  it("total com dias e horários vira lifetime_budget + adset_schedule", () => {
    const p = plan(sched);
    expect(p).toMatchObject({ budgetType: "TOTAL", dailyBudgetCents: null, lifetimeBudgetCents: 30000 });
    expect(p.schedule).toEqual({
      days: [1, 2, 3, 4, 5],
      ranges: [
        { startHour: 8, endHour: 12 },
        { startHour: 14, endHour: 18 },
      ],
    });
    const s = buildAdSetParams(p, "1", null, TODAY);
    expect(s.daily_budget).toBeUndefined();
    expect(s.lifetime_budget).toBe("30000");
    expect(JSON.parse(s.pacing_type!)).toEqual(["day_parting"]);
    expect(JSON.parse(s.adset_schedule!)).toEqual([
      { start_minute: 480, end_minute: 720, days: [1, 2, 3, 4, 5], timezone_type: "USER" },
      { start_minute: 840, end_minute: 1080, days: [1, 2, 3, 4, 5], timezone_type: "USER" },
    ]);
    expect(describeSchedule(p.schedule)).toBe("Seg a Sex, 08h–12h e 14h–18h");
    expect(campaignMaxSpend(p)).toEqual({ dailyCents: 3000, days: 10, totalCents: 30000 });
  });

  it("total sem horários não manda programação", () => {
    const p = plan({ ...sched, scheduleOn: "" });
    expect(p.schedule).toBeNull();
    const s = buildAdSetParams(p, "1", null, TODAY);
    expect(s.lifetime_budget).toBe("30000");
    expect(s.adset_schedule).toBeUndefined();
  });

  it("recusa horários com orçamento diário e total sem término", () => {
    const daily = parseCampaignPlan({ ...base, ...sched, budgetType: "DIARIO", dailyBudget: "50,00" }, TODAY);
    expect(daily).toMatchObject({ ok: false, message: expect.stringMatching(/orçamento total/) });
    const noEnd = parseCampaignPlan({ ...base, ...sched, endDate: "" }, TODAY);
    expect(noEnd).toMatchObject({ ok: false, message: expect.stringMatching(/data de término/) });
  });

  it("confere o mínimo do total, dias e faixas", () => {
    const low = parseCampaignPlan({ ...base, ...sched, dailyBudget: "50,00" }, TODAY);
    expect(low).toMatchObject({ ok: false, message: expect.stringMatching(/mínimo R\$ 6,00 por dia/) });
    const noDays = parseCampaignPlan({ ...base, ...sched, scheduleDays: [] }, TODAY);
    expect(noDays.ok).toBe(false);
    const inverted = parseCampaignPlan(
      { ...base, ...sched, scheduleRanges: [{ startHour: 18, endHour: 8 }] },
      TODAY,
    );
    expect(inverted.ok).toBe(false);
    const overlap = parseCampaignPlan(
      {
        ...base,
        ...sched,
        scheduleRanges: [
          { startHour: 8, endHour: 12 },
          { startHour: 11, endHour: 14 },
        ],
      },
      TODAY,
    );
    expect(overlap).toMatchObject({ ok: false, message: expect.stringMatching(/sobrepor/) });
  });

  it("todos os dias o dia inteiro equivale a sem programação", () => {
    const p = plan({
      ...sched,
      scheduleDays: [0, 1, 2, 3, 4, 5, 6],
      scheduleRanges: [{ startHour: 0, endHour: 24 }],
    });
    expect(p.schedule).toBeNull();
  });
});
