import { describe, expect, it } from "vitest";
import {
  defaultVariableLines,
  filterProductsByQuery,
  productsForCategory,
  productsForStore,
  wizardStores,
  type EstablishmentPurchase,
  type WizardStoreProduct,
} from "@/lib/purchases/store-products";

function purchase(partial: Partial<EstablishmentPurchase> & Pick<EstablishmentPurchase, "storeName" | "items">): EstablishmentPurchase {
  return {
    transactionId: partial.transactionId ?? "tx",
    storeName: partial.storeName,
    city: partial.city ?? null,
    merchantKey: partial.merchantKey ?? null,
    description: partial.description ?? partial.storeName,
    transactionCategoryName: partial.transactionCategoryName ?? null,
    items: partial.items,
  };
}

describe("produtos do estabelecimento", () => {
  it("junta o mesmo produto e separa outra loja", () => {
    const stores = wizardStores(
      [
        purchase({
          storeName: "Frutos da Roça",
          items: [{ productId: "p1", name: "Cesta", brand: null, unit: "un", categorySlug: "hortifruti" }],
        }),
        purchase({
          transactionId: "older",
          storeName: "FRUTOS DA ROCA",
          items: [{ productId: "p1", name: "Cesta de frutas", brand: "Sítio", unit: "un", categorySlug: "hortifruti" }],
        }),
        purchase({
          transactionId: "bakery",
          storeName: "Grandi Pão",
          items: [{ productId: "p2", name: "Pão", brand: null, unit: "un", categorySlug: "padaria" }],
        }),
      ],
      { storeName: "FRUTOS DA ROCA", merchantKey: "frutosdaroca" }
    );

    const frutos = productsForStore(stores, "FRUTOS DA ROCA");
    expect(frutos.map((product) => product.name)).toEqual(["Cesta"]);
    expect(frutos[0]?.brand).toBe("Sítio");
    expect(productsForStore(stores, "Grandi Pão").map((product) => product.name)).toEqual(["Pão"]);
  });

  it("traz produtos do mesmo estabelecimento mesmo com o nome da loja diferente", () => {
    const stores = wizardStores(
      [
        purchase({
          storeName: "Farmácia Bella",
          merchantKey: "bellafarma",
          description: "BELLA FARMA",
          items: [
            { productId: "a", name: "Dipirona", brand: null, unit: "un", categorySlug: "farmacia" },
            { productId: "b", name: "Band-aid", brand: null, unit: "un", categorySlug: "farmacia" },
          ],
        }),
      ],
      { storeName: "BELLA FARMA", merchantKey: "bellafarma" }
    );

    expect(productsForStore(stores, "BELLA FARMA").map((product) => product.name)).toEqual([
      "Band-aid",
      "Dipirona",
    ]);
  });

  it("não mistura produto de outro estabelecimento", () => {
    const stores = wizardStores(
      [
        purchase({
          storeName: "Bella Farma",
          merchantKey: "bellafarma",
          items: [{ productId: "a", name: "Dipirona", brand: null, unit: "un", categorySlug: "farmacia" }],
        }),
      ],
      { storeName: "FRUTOS DA ROCA", merchantKey: "frutosdaroca" }
    );

    expect(productsForStore(stores, "FRUTOS DA ROCA")).toEqual([]);
  });

  it("preenche o único produto com o valor do lançamento", () => {
    const [line] = defaultVariableLines(
      [
        {
          key: "id:p1",
          productId: "p1",
          name: "Cesta",
          brand: "",
          unit: "un",
          categorySlug: "hortifruti",
        },
      ],
      3400,
      "cat"
    );
    expect(line).toMatchObject({ name: "Cesta", quantity: "1", unitPrice: "34,00" });
  });

  it("deixa a lista vazia quando há mais de um produto", () => {
    expect(
      defaultVariableLines(
        [
          { key: "a", productId: "a", name: "Dipirona", brand: "", unit: "un", categorySlug: "farmacia" },
          { key: "b", productId: "b", name: "Band-aid", brand: "", unit: "un", categorySlug: "farmacia" },
        ],
        1700,
        "cat"
      )
    ).toEqual([]);
  });

  it("abre um produto novo com o valor do lançamento quando a loja ainda não tem cadastro", () => {
    expect(defaultVariableLines([], 4018, "cat")[0]).toMatchObject({
      name: "",
      unitPrice: "40,18",
    });
  });

  it("lista produtos da categoria em outras lojas e ignora outra categoria", () => {
    const purchases = [
      purchase({
        storeName: "Padaria do Bairro",
        transactionCategoryName: "Padaria",
        items: [
          { productId: "pao", name: "Pão", brand: null, unit: "un", categorySlug: "cat-padaria" },
          { productId: "sonho", name: "Sonho", brand: null, unit: "un", categorySlug: "cat-padaria" },
        ],
      }),
      purchase({
        storeName: "Outra Padaria",
        transactionCategoryName: "Padaria",
        items: [{ productId: "frances", name: "Pão francês", brand: null, unit: "un", categorySlug: "padaria" }],
      }),
      purchase({
        storeName: "Bella Farma",
        transactionCategoryName: "Saúde",
        items: [{ productId: "dip", name: "Dipirona", brand: null, unit: "un", categorySlug: "saude" }],
      }),
    ];

    expect(
      productsForCategory(purchases, { id: "cat-padaria", name: "Padaria" }).map((product) => product.name)
    ).toEqual(["Pão", "Pão francês", "Sonho"]);
  });

  it("ao escrever pao encontra o pão já cadastrado", () => {
    const products: WizardStoreProduct[] = [
      { key: "sonho", productId: "sonho", name: "Sonho", brand: "", unit: "un", categorySlug: "padaria" },
      { key: "pao", productId: "pao", name: "Pão", brand: "", unit: "un", categorySlug: "padaria" },
      { key: "frances", productId: "frances", name: "Pão francês", brand: "", unit: "un", categorySlug: "padaria" },
    ];
    expect(filterProductsByQuery(products, "pao").map((product) => product.name)).toEqual(["Pão", "Pão francês"]);
  });
});
