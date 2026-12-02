import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { parseItauCheckingText } from "@/lib/parsers/itau-checking";

const SAMPLE = `
Lançamentos futuros
Saídas futuras
Data Lançamentos Descrição Valor (R$) Saldo (R$)
03/12/2026
DÉBITO AUTOMÁTICOFATURA PERSON MULT
BLACK
-2.955,01
Lançamentos
Data Lançamentos Descrição Valor (R$) Saldo (R$)
02/12/2026
COMPRA DÉBITOLEO CARNES
-111,93
02/12/2026
COMPRA DÉBITOEMPORIO SARANDY PORTO
-14,28
01/12/2026
13.441,89
01/12/2026
PAGAMENTO DE
CAPITALIZAÇÃO
CAP PIC 15/60
-92,48
01/12/2026
PAGAMENTO DE
CAPITALIZAÇÃO
CAP PIC 15/60
-92,48
01/12/2026
PIX RECEBIDOBRUNO LUDOVICO DE
ALMEIDA
1.000,00
01/12/2026
COMPRA DÉBITOALLPARK
EMPREENDIMENTO
-25,00
01/12/2026
DÉBITO AUTOMÁTICOFATURA ITAU MC PLATINUM
-902,41
01/11/2026
ESTORNO DE COMPRA
DÉBITO
-JOICI
84,00
Posição consolidada
saldo disponível
`;

describe("parseItauCheckingText", () => {
  const result = parseItauCheckingText(SAMPLE);
  const purchases = result.transactions.filter((tx) => !tx.isPayment);

  it("ignora saldo, futuro, entrada e pagamento de fatura", () => {
    expect(purchases.map((tx) => tx.description)).toEqual([
      "LEO CARNES",
      "EMPORIO SARANDY PORTO",
      "PAGAMENTO DE CAPITALIZAÇÃO CAP PIC 15/60",
      "PAGAMENTO DE CAPITALIZAÇÃO CAP PIC 15/60",
      "ALLPARK EMPREENDIMENTO",
    ]);
    expect(result.transactions.some((tx) => tx.date.startsWith("2026-12-03"))).toBe(false);
    expect(result.transactions.some((tx) => tx.description.includes("BRUNO"))).toBe(true);
    expect(result.transactions.find((tx) => tx.description.includes("BRUNO"))?.isPayment).toBe(true);
    expect(result.transactions.find((tx) => tx.description.includes("PLATINUM"))?.isPayment).toBe(true);
  });

  it("guarda a data, o valor e o mês de cada saída", () => {
    expect(purchases[0]).toMatchObject({
      date: "2026-12-02",
      amountCents: 11193,
      referenceMonth: "2026-12",
      merchantKey: "leocarnes",
    });
    expect(purchases[3]).toMatchObject({
      date: "2026-12-01",
      amountCents: 9248,
    });
    expect(purchases[4]).toMatchObject({
      description: "ALLPARK EMPREENDIMENTO",
      amountCents: 2500,
    });
  });
});

describe("extrato real da conta", () => {
  it("lê o PDF diário sem derrubar compra repetida", async () => {
    const pdfParse = (await import("pdf-parse")).default;
    const buffer = readFileSync("C:/Users/Daniel Ranna/Desktop/document.pdf");
    const data = await pdfParse(buffer);
    const { parseItauCheckingText: parse } = await import("@/lib/parsers/itau-checking");
    const result = parse(data.text);
    const purchases = result.transactions.filter((tx) => !tx.isPayment);

    expect(purchases.some((tx) => tx.description === "LEO CARNES" && tx.amountCents === 11193)).toBe(
      true
    );
    expect(
      purchases.filter((tx) => tx.description.includes("CAP PIC 15/60") && tx.amountCents === 9248)
    ).toHaveLength(2);
    expect(result.transactions.some((tx) => tx.date === "2026-12-03")).toBe(false);
    expect(purchases.some((tx) => tx.amountCents === 1344189)).toBe(false);
    expect(purchases.length).toBeGreaterThan(80);
  });
});
