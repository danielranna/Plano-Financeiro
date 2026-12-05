import { describe, expect, it } from "vitest";
import { matchProduct, suggestProductGroups, type ProductIdentity } from "@/lib/purchases/identity";

const ovo: ProductIdentity = { id: "ovo", name: "Ovo", key: "ovo", aliasKeys: ["ovo vermelho"] };

describe("identidade do produto", () => {
  it("reconhece o nome da nota como o mesmo produto", () => {
    expect(matchProduct("OVO BRANCO C/12", [ovo])?.id).toBe("ovo");
    expect(matchProduct("Ovo vermelho", [ovo])?.id).toBe("ovo");
  });

  it("não mistura dois produtos que empatam", () => {
    const outro: ProductIdentity = { id: "outro", name: "Ovo caipira", key: "ovo caipira", aliasKeys: [] };
    expect(matchProduct("Ovo branco", [ovo, outro])?.id).toBe("ovo");
    expect(matchProduct("Ovo", [ovo, { ...ovo, id: "copia", name: "Ovo", key: "ovo", aliasKeys: [] }])).toBeNull();
  });

  it("sugere juntar ovo vermelho e ovo branco", () => {
    const groups = suggestProductGroups([
      { id: "1", name: "Ovo vermelho" },
      { id: "2", name: "Ovo branco" },
      { id: "3", name: "Sabão em pó" },
    ]);
    expect(groups).toEqual([{ key: "ovo", name: "Ovo", productIds: ["1", "2"] }]);
  });
});
