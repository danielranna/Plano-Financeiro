import { describe, expect, it } from "vitest";
import {
  computeMonthOverMonthComparison,
  computeOwedByCategory,
  computeSelfByCategory,
  computeSpendingByCategory,
  computeTransactionSummary,
  getPersonOwedTransactions,
  getSelfTransactions,
  groupTransactionsByCategory,
  resolveMonthComparison,
} from "@/lib/transactions/summary";
import type { Person, Transaction } from "@/types/database";

const people: Person[] = [
  {
    id: "pai",
    user_id: "u1",
    household_id: null,
    scope: "personal",
    name: "Pai",
    color: "#f00",
    created_at: "",
  },
  {
    id: "namorada",
    user_id: "u1",
    household_id: null,
    scope: "personal",
    name: "Namorada",
    color: "#0f0",
    created_at: "",
  },
];

const transactions = [
  {
    id: "1",
    amount_cents: 10000,
    transaction_date: "2026-05-10",
    category_id: "cat1",
    category: { name: "Alimentação", color: "#f00" },
    account: { bank: "itau" as const, name: "Itaú" },
    splits: [{ person_id: "pai", amount_cents: 5000, person: people[0] }],
  },
  {
    id: "2",
    amount_cents: 5000,
    transaction_date: "2026-05-05",
    category_id: "cat2",
    category: { name: "Lazer", color: "#0f0" },
    account: { bank: "nubank" as const, name: "Nubank" },
    splits: [{ person_id: "namorada", amount_cents: 2500, person: people[1] }],
  },
] as Transaction[];

describe("computeTransactionSummary", () => {
  it("aggregates by bank and person", () => {
    const summary = computeTransactionSummary(transactions, people);
    expect(summary.itauTotal).toBe(10000);
    expect(summary.nubankTotal).toBe(5000);
    expect(summary.grandTotal).toBe(15000);
    expect(summary.totalOwed).toBe(7500);
    expect(summary.selfTotal).toBe(7500);
    expect(summary.byPerson).toHaveLength(2);
  });

  it("não trata a divisão do boleto entre pai e tio como dinheiro a receber", () => {
    const summary = computeTransactionSummary(
      [
        {
          id: "luz",
          amount_cents: 579910,
          transaction_date: "2026-12-03",
          account: { bank: "itau" as const, name: "Conta Corrente" },
          splits: [
            { person_id: "pai", amount_cents: 289955, person: people[0] },
            { person_id: "tio", amount_cents: 289955, person: { ...people[1], id: "tio", name: "Tio" } },
          ],
        } as Transaction,
      ],
      people
    );
    expect(summary.totalOwed).toBe(0);
    expect(summary.selfTotal).toBe(0);
    expect(summary.byPerson.map((person) => person.total)).toEqual([289955, 289955]);
  });
});

describe("computeSpendingByCategory", () => {
  it("sums full transaction amounts by category", () => {
    const result = computeSpendingByCategory(transactions);
    expect(result.reduce((s, item) => s + item.total, 0)).toBe(15000);
  });

  it("tira da sua parte o que foi dividido com outra pessoa", () => {
    const result = computeSpendingByCategory(
      [
        {
          id: "luz",
          amount_cents: 579910,
          category_id: "fixo",
          category: { id: "fixo", name: "Custo Fixo", color: "#a855f7" },
          splits: [{ person_id: "bruno", amount_cents: 289955 }],
        } as Transaction,
      ],
      { ownShareOnly: true }
    );
    expect(result).toEqual([
      expect.objectContaining({ name: "Custo Fixo", total: 289955 }),
    ]);
  });
});

describe("getPersonOwedTransactions", () => {
  it("returns only transactions with split for person", () => {
    const result = getPersonOwedTransactions(transactions, "pai");
    expect(result).toHaveLength(1);
    expect(result[0].owedCents).toBe(5000);
  });
});

describe("computeOwedByCategory", () => {
  it("sums owed amounts by category", () => {
    const owed = getPersonOwedTransactions(transactions, "pai");
    const result = computeOwedByCategory(owed);
    expect(result[0].total).toBe(5000);
  });
});

describe("getSelfTransactions", () => {
  it("returns self share after splits", () => {
    const result = getSelfTransactions(transactions);
    expect(result).toHaveLength(2);
    expect(result.reduce((s, item) => s + item.selfCents, 0)).toBe(7500);
  });
});

describe("computeSelfByCategory", () => {
  it("groups self spending by category", () => {
    const self = getSelfTransactions(transactions);
    const result = computeSelfByCategory(self);
    expect(result.reduce((s, item) => s + item.total, 0)).toBe(7500);
  });
});

describe("groupTransactionsByCategory", () => {
  it("groups transactions with totals", () => {
    const result = groupTransactionsByCategory(transactions);
    expect(result.length).toBeGreaterThan(0);
    expect(result.reduce((s, g) => s + g.transactions.length, 0)).toBe(2);
  });
});

describe("computeMonthOverMonthComparison", () => {
  it("computes deltas between months per category", () => {
    const current = [
      { categoryId: "cat-a", name: "Lazer", color: "#f00", total: 15000 },
      { categoryId: "cat-b", name: "Mercado", color: "#0f0", total: 8000 },
    ];
    const previous = [
      { categoryId: "cat-a", name: "Lazer", color: "#f00", total: 10000 },
      { categoryId: "cat-b", name: "Mercado", color: "#0f0", total: 12000 },
    ];

    const result = computeMonthOverMonthComparison(current, previous);
    const lazer = result.find((item) => item.name === "Lazer");
    const mercado = result.find((item) => item.name === "Mercado");

    expect(lazer?.delta).toBe(5000);
    expect(mercado?.delta).toBe(-4000);
  });

  it("includes categories that only appear in the previous month", () => {
    const current = [
      { categoryId: "cat-a", name: "Lazer", color: "#f00", total: 0 },
    ];
    const previous = [
      { categoryId: "cat-b", name: "Viagem", color: "#00f", total: 5000 },
    ];

    const result = computeMonthOverMonthComparison(current, previous);
    expect(result.some((item) => item.name === "Viagem")).toBe(true);
    expect(result.find((item) => item.name === "Viagem")?.previousTotal).toBe(5000);
    expect(result.find((item) => item.name === "Viagem")?.currentTotal).toBe(0);
  });
});

describe("resolveMonthComparison", () => {
  it("scopes comparison to self spending", () => {
    const transactions: Transaction[] = [
      {
        id: "1",
        reference_month: "2026-05",
        amount_cents: 10000,
        category_id: "cat-a",
        category: { id: "cat-a", name: "Lazer", color: "#f00" },
        splits: [{ person_id: "p1", amount_cents: 4000 }],
      } as Transaction,
      {
        id: "2",
        reference_month: "2026-06",
        amount_cents: 12000,
        category_id: "cat-a",
        category: { id: "cat-a", name: "Lazer", color: "#f00" },
        splits: [{ person_id: "p1", amount_cents: 2000 }],
      } as Transaction,
    ];

    const result = resolveMonthComparison(transactions, "2026-06", {
      type: "self",
    });

    expect(result?.previousMonth).toBe("2026-05");
    expect(result?.items[0]?.previousTotal).toBe(6000);
    expect(result?.items[0]?.currentTotal).toBe(10000);
  });
});
