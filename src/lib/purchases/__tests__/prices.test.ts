import { describe, expect, it } from "vitest";
import {
  compareKey,
  lineTotalCents,
  priceGroups,
  productCompareKey,
  statementDifferenceCents,
  type PricePurchase,
} from "@/lib/purchases/prices";

describe("purchase prices", () => {
  it("agrupa o mesmo produto ignorando acento e peso no nome", () => {
    expect(compareKey("Feijão 1kg")).toBe(compareKey("feijao"));
  });

  it("separa o mesmo produto por marca e junta o que não tem marca", () => {
    expect(productCompareKey("Arroz", "Tio João")).toBe(productCompareKey("arroz", "tio joao"));
    expect(productCompareKey("Arroz", "Tio João")).not.toBe(productCompareKey("Arroz", "Camil"));
    expect(productCompareKey("Pão francês", "")).toBe(productCompareKey("pao frances", null));
    expect(productCompareKey("Pão francês", "")).not.toBe(productCompareKey("Pão francês", "Wickbold"));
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

  it("não mistura arroz de marcas diferentes", () => {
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
            compareKey: productCompareKey("Arroz", "Tio João"),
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
            compareKey: productCompareKey("Arroz", "Camil"),
            categorySlug: "mantimentos",
            quantity: 1,
            unit: "kg",
            unitPriceCents: 649,
          },
        ],
      },
    ];

    const groups = priceGroups(purchases);
    expect(groups).toHaveLength(2);
    expect(groups.map((group) => group.brand).sort()).toEqual(["Camil", "Tio João"]);
  });
});
