import { describe, expect, it } from "vitest";
import {
  compareKey,
  lineTotalCents,
  priceGroups,
  statementDifferenceCents,
  type PricePurchase,
} from "@/lib/purchases/prices";

describe("purchase prices", () => {
  it("agrupa o mesmo produto ignorando acento e peso no nome", () => {
    expect(compareKey("Feijão 1kg")).toBe(compareKey("feijao"));
  });

  it("trata o produto pelo nome, sem a marca", () => {
    expect(compareKey("Maionese")).toBe(compareKey("maionese"));
  });

  it("calcula o total da linha em centavos", () => {
    expect(lineTotalCents(1.5, 1000)).toBe(1500);
    expect(lineTotalCents(3, 333)).toBe(999);
  });

  it("fecha a compra quando a soma dos itens bate com o extrato", () => {
    expect(statementDifferenceCents(40359, 40359)).toBe(0);
    expect(statementDifferenceCents(-1000, 1000)).toBe(0);
    expect(statementDifferenceCents(1000, 900)).toBe(-100);
  });

  it("marca o menor preço unitário entre lojas", () => {
    const purchases: PricePurchase[] = [
      {
        id: "p1",
        transactionId: "t1",
        storeId: "s1",
        storeName: "Atacadão",
        purchasedAt: "2026-11-02",
        items: [
          {
            id: "i1",
            name: "Feijão",
            compareKey: "feijao",
            categorySlug: "mantimentos",
            quantity: 1,
            unit: "kg",
            unitPriceCents: 799,
          },
        ],
      },
      {
        id: "p2",
        transactionId: "t2",
        storeId: "s2",
        storeName: "Carrefour",
        purchasedAt: "2026-11-20",
        items: [
          {
            id: "i2",
            name: "Feijão 1kg",
            compareKey: "feijao",
            categorySlug: "mantimentos",
            quantity: 2,
            unit: "kg",
            unitPriceCents: 649,
          },
        ],
      },
    ];

    const [group] = priceGroups(purchases);
    expect(group.name).toBe("Feijão 1kg");
    expect(group.cheapestCents).toBe(649);
    expect(group.highestCents).toBe(799);
    expect(group.points.map((point) => point.storeName)).toEqual(["Carrefour", "Atacadão"]);
  });

  it("junta o produto e compara marca e loja na mesma lista", () => {
    const purchases: PricePurchase[] = [
      {
        id: "p1",
        transactionId: "t1",
        storeId: "s1",
        storeName: "Atacadão",
        purchasedAt: "2026-11-02",
        items: [
          {
            id: "i1",
            name: "Arroz",
            brand: "Tio João",
            compareKey: "arroz",
            categorySlug: "mantimentos",
            quantity: 1,
            unit: "kg",
            unitPriceCents: 799,
          },
        ],
      },
      {
        id: "p2",
        transactionId: "t2",
        storeId: "s2",
        storeName: "Carrefour",
        purchasedAt: "2026-11-20",
        items: [
          {
            id: "i2",
            name: "Arroz",
            brand: "Camil",
            compareKey: "arroz",
            categorySlug: "mantimentos",
            quantity: 1,
            unit: "kg",
            unitPriceCents: 649,
          },
        ],
      },
    ];

    const groups = priceGroups(purchases);
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe("Arroz");
    expect(groups[0].cheapestCents).toBe(649);
    expect(groups[0].points.map((point) => point.brand).sort()).toEqual(["Camil", "Tio João"]);
  });

  it("soma o gasto de nomes diferentes ligados ao mesmo produto", () => {
    const purchases: PricePurchase[] = [
      {
        id: "p1",
        transactionId: "t1",
        storeId: "s1",
        storeName: "Assaí",
        purchasedAt: "2026-12-03",
        items: [
          {
            id: "i1",
            name: "Ovo vermelho",
            compareKey: "ovo vermelho",
            productId: "ovo",
            productName: "Ovo",
            categorySlug: "hortifruti",
            quantity: 1,
            unit: "un",
            unitPriceCents: 1000,
            totalCents: 1000,
          },
          {
            id: "i2",
            name: "Ovo branco",
            compareKey: "ovo branco",
            productId: "ovo",
            productName: "Ovo",
            categorySlug: "hortifruti",
            quantity: 1,
            unit: "un",
            unitPriceCents: 1200,
            totalCents: 1200,
          },
        ],
      },
    ];

    const [group] = priceGroups(purchases);
    expect(group.name).toBe("Ovo");
    expect(group.spentCents).toBe(2200);
    expect(group.points).toHaveLength(2);
  });
});
