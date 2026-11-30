import { describe, expect, it } from "vitest";
import {
  computeBalance,
  creditCost,
  monthStart,
  nextMonthStart,
  splitCharge,
  videoMinutes,
} from "./ai-credits";

describe("créditos de IA", () => {
  it("calcula o custo por ação, arredondando quantidades para cima", () => {
    expect(creditCost("analise")).toBe(10);
    expect(creditCost("transcricao", 2.1)).toBe(3);
    expect(creditCost("video", 3)).toBe(6);
    expect(creditCost("imagem", 0)).toBe(10);
    expect(videoMinutes(61_000)).toBe(2);
    expect(videoMinutes(null)).toBe(1);
  });

  it("usa a cota do mês primeiro e depois os pacotes extras", () => {
    const b = computeBalance({ plan: "essencial", planUsedThisMonth: 295, extraGranted: 100, extraUsed: 40 });
    expect(b).toMatchObject({ monthly: 300, planLeft: 5, extraLeft: 60, available: 65 });
    expect(splitCharge(b, 10)).toEqual({ fromPlan: 5, fromExtra: 5 });
    expect(splitCharge(b, 66)).toBeNull();
    expect(splitCharge(b, 0)).toBeNull();
  });

  it("plano desconhecido cai no Essencial e uso acima da cota não fica negativo", () => {
    const b = computeBalance({ plan: "ouro", planUsedThisMonth: 999, extraGranted: 0, extraUsed: 0 });
    expect(b.plan).toBe("essencial");
    expect(b.available).toBe(0);
  });

  it("o mês começa à meia-noite do dia 1º no horário de São Paulo", () => {
    // 1º/12 às 01:00 em São Paulo = 04:00 UTC; ainda é novembro em UTC-3 às 02:59 UTC.
    expect(monthStart(new Date("2026-12-01T02:59:00Z")).toISOString()).toBe("2026-11-01T03:00:00.000Z");
    expect(monthStart(new Date("2026-12-01T03:00:00Z")).toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(nextMonthStart(new Date("2026-12-15T12:00:00Z")).toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
});
