import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lineTotalCents } from "@/lib/purchases/prices";
import { parseNfceText, parseReceiptMarkdown } from "@/lib/purchases/receipt";

const sample = `
| # | Código | Descrição | Qtd. | UN | VL. UN (R$) | VL. ITEM (R$) |
| 001 | 1 | ARROZ CRISTAL T1 PC | 1 | UN | 25,89 | 25,89 |
| 006 | 2 | FILE PEITO FGO SUPE | 2 | UN | 19,99 | 39,98 |
| 008 | 3 | AP BARBEAR GILLETTE | 1 | UN | 7,99 | 7,99 |
| 009 | 3 | AP BARBEAR GILLETTE | 1 | UN | 7,99 | 7,99 |
| 017 | 4 | DETERGENTE YPE FR 5 | 3 | UN | 2,39 | 7,17 |
| 021 | 5 | FEIJAO CARIOCA BARA | 1 | UN | 11,49 | 11,49 |
| 015 | 6 | LIMP PERF CASA E PE | 1 | UN | 10,99 | 10,99 |
| 029 | 7 | BATATA DOCE UNIAO | 2,314 | KG | 5,99 | 13,86 |
`;

describe("nota fiscal", () => {
  const parsed = parseReceiptMarkdown(sample);

  it("junta a mesma linha repetida e lê quantidade com vírgula", () => {
    const gillette = parsed.lines.find((line) => line.raw.includes("GILLETTE"));
    expect(gillette?.quantity).toBe(2);
    expect(gillette?.productName).toBe("Aparelho de barbear");
    expect(gillette?.brand).toBe("Gillette");
    expect(gillette?.status).toBe("entendeu");

    const batata = parsed.lines.find((line) => line.raw.includes("BATATA"));
    expect(batata?.quantity).toBeCloseTo(2.314);
    expect(batata?.unit).toBe("kg");
  });

  it("separa produto e marca quando a nota é clara", () => {
    const arroz = parsed.lines.find((line) => line.raw.startsWith("ARROZ"));
    expect(arroz?.productName).toBe("Arroz");
    expect(arroz?.brand).toBe("Cristal");
    expect(arroz?.status).toBe("entendeu");

    const ype = parsed.lines.find((line) => line.raw.includes("YPE"));
    expect(ype?.productName).toBe("Detergente");
    expect(ype?.brand).toBe("Ypê");
    expect(ype?.status).toBe("entendeu");
  });

  it("pede revisão quando sobra um pedaço ou a marca veio cortada", () => {
    const file = parsed.lines.find((line) => line.raw.startsWith("FILE"));
    expect(file?.productName).toBe("Filé de peito de frango");
    expect(file?.status).toBe("revisar");
    expect(file?.note).toContain("SUPE");

    const feijao = parsed.lines.find((line) => line.raw.startsWith("FEIJAO"));
    expect(feijao?.productName).toBe("Feijão carioca");
    expect(feijao?.brand).toBe("Barão");
    expect(feijao?.status).toBe("revisar");

    const limpa = parsed.lines.find((line) => line.raw.startsWith("LIMP"));
    expect(limpa?.productName).toBe("Limpador perfumado");
    expect(limpa?.brand).toBe("");
    expect(limpa?.note).toContain("CASA E PE");
  });

  it("prefere a marca que você já cadastrou", () => {
    const note = "| 001 | 1 | ARROZ TIO JOAO | 1 | UN | 5,00 | 5,00 |";
    const parsedWithCatalog = parseReceiptMarkdown(note, [{ name: "Arroz", brands: ["Tio João"] }]);
    const arroz = parsedWithCatalog.lines[0];
    expect(arroz?.productName).toBe("Arroz");
    expect(arroz?.brand).toBe("Tio João");
    expect(arroz?.status).toBe("entendeu");
  });
});

describe("NFC-e da consulta SEFAZ", () => {
  const text = readFileSync(new URL("./fixtures/nfce-sefaz.txt", import.meta.url), "utf8");
  const parsed = parseNfceText(text);

  it("lê loja, data, total pago e desconto", () => {
    expect(parsed.storeName).toBe("Assaí");
    expect(parsed.city).toBe("Goiânia");
    expect(parsed.purchasedAt).toBe("2026-12-03");
    expect(parsed.totalCents).toBe(53141);
    expect(parsed.discountCents).toBe(180);
    expect(parsed.note).toContain("PIX");
    expect(parsed.note).toContain("Loja 105");
  });

  it("fecha a soma dos itens com o valor pago, já com o desconto", () => {
    const itemsCents = parsed.lines.reduce(
      (sum, line) => sum + lineTotalCents(line.quantity, line.unitPriceCents),
      0
    );
    expect(itemsCents - (parsed.discountCents ?? 0)).toBe(parsed.totalCents);
    expect(parsed.warnings).toEqual([]);
  });

  it("entende produto, marca, quantidade e junta a mesma linha", () => {
    const arroz = parsed.lines.find((line) => line.raw.startsWith("ARR"));
    expect(arroz?.productName).toBe("Arroz");
    expect(arroz?.brand).toBe("Cristal");
    expect(arroz?.unitPriceCents).toBe(2790);

    const oleo = parsed.lines.find((line) => line.raw.includes("LIZA"));
    expect(oleo?.productName).toBe("Óleo de soja");
    expect(oleo?.brand).toBe("Liza");
    expect(oleo?.quantity).toBe(6);

    const queijo = parsed.lines.filter((line) => line.raw.includes("MUSS"));
    expect(queijo.reduce((sum, line) => sum + line.quantity, 0)).toBeCloseTo(0.41, 2);

    const leite = parsed.lines.find((line) => line.raw.includes("LTE"));
    expect(leite?.productName).toBe("Leite integral");
    expect(leite?.brand).toBe("Piracanjuba");
    expect(leite?.status).toBe("entendeu");
    expect(leite?.quantity).toBe(6);

    const banana = parsed.lines.find((line) => line.raw.includes("BANANA"));
    expect(banana?.productName).toBe("Banana nanica");
    expect(banana?.unit).toBe("kg");
    expect(banana?.quantity).toBeCloseTo(1.495, 3);

    const feijao = parsed.lines.find((line) => line.raw.includes("FEIJ PTO"));
    expect(feijao?.productName).toBe("Feijão preto");
    expect(feijao?.brand).toBe("Cristal");
    expect(feijao?.quantity).toBe(2);
  });
});

describe.skipIf(!existsSync("C:/Users/Daniel Ranna/Desktop/nota_fiscal.md"))("nota fiscal de exemplo", () => {
  const path = "C:/Users/Daniel Ranna/Desktop/nota_fiscal.md";

  it("lê a nota completa e a data", () => {
    const parsed = parseReceiptMarkdown(readFileSync(path, "utf8"));
    expect(parsed.purchasedAt).toBe("2026-11-05");
    expect(parsed.totalCents).toBe(40359);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.lines.length).toBeGreaterThan(20);
  });
});
