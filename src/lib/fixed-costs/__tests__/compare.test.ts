import { describe, expect, it } from "vitest";
import { compareFixedCost, fixedCostBoards, splitByExpenseKind } from "@/lib/fixed-costs/compare";

describe("custo fixo", () => {
  it("compara o estimado com o gasto real", () => {
    expect(compareFixedCost(18000, 18000).differenceCents).toBe(0);
    expect(compareFixedCost(18000, 20000).differenceCents).toBe(2000);
    expect(compareFixedCost(18000, 15000).differenceCents).toBe(-3000);
  });

  it("separa fixos e variáveis e soma só o que foi ligado àquele custo", () => {
    const rows = [
      { id: "1", fixedEntryId: "diarista", amountCents: 18000 },
      { id: "2", fixedEntryId: null, amountCents: 53141 },
      { id: "3", fixedEntryId: "diarista", amountCents: 2000 },
    ];
    const split = splitByExpenseKind(rows);
    expect(split.fixed.map((row) => row.id)).toEqual(["1", "3"]);
    expect(split.variable.map((row) => row.id)).toEqual(["2"]);

    const [diarista, aluguel] = fixedCostBoards(
      [
        { id: "diarista", label: "Diarista", estimatedCents: 18000 },
        { id: "aluguel", label: "Aluguel", estimatedCents: 120000 },
      ],
      rows.map((row) => ({
        ...row,
        description: row.id,
        date: "2026-12-03",
      }))
    );
    expect(diarista?.actualCents).toBe(20000);
    expect(diarista?.differenceCents).toBe(2000);
    expect(aluguel?.actualCents).toBe(0);
    expect(aluguel?.transactions).toEqual([]);
  });
});
