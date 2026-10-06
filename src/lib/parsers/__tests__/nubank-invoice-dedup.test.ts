import { readFileSync, existsSync } from "fs";
import { describe, expect, it } from "vitest";
import { assignUniqueDedupHashes, buildDedupHash } from "@/lib/merchants/normalize";
import { parseNubankCsv } from "@/lib/parsers/nubank-csv";

const duplicateInvoice = `date,title,amount
2026-09-22,Uber - NuPay,"7,95"
2026-09-22,Uber - NuPay,"7,95"
2026-09-07,Pagamento recebido,"- 4.144,54"
2026-08-31,Ticketmaster Brasil - Parcela 11/11,"212,76"
`;

function hashesFor(content: string) {
  const importable = parseNubankCsv(content).transactions.filter((tx) => !tx.isPayment);
  return importable.map((tx) =>
    buildDedupHash({
      accountId: "account",
      cardId: "card",
      date: tx.date,
      amountCents: tx.amountCents,
      merchantKey: tx.merchantKey,
      installmentCurrent: tx.installmentCurrent,
    })
  );
}

describe("Nubank invoice with repeated purchases", () => {
  it("keeps both identical Uber charges and gives them different hashes", () => {
    const parsed = parseNubankCsv(duplicateInvoice);
    const ubers = parsed.transactions.filter(
      (tx) => tx.date === "2026-09-22" && tx.amountCents === 795
    );

    expect(ubers).toHaveLength(2);
    expect(parsed.transactions.some((tx) => tx.isPayment)).toBe(true);

    const hashes = hashesFor(duplicateInvoice);
    expect(new Set(hashes).size).toBe(hashes.length - 1);
    expect(new Set(assignUniqueDedupHashes(hashes)).size).toBe(hashes.length);
  });

  it("parses the October 2026 Nubank file without dropping the repeated Uber", () => {
    const invoicePath =
      "C:/Users/danie/OneDrive/Área de Trabalho/Nubank_2026-10-07.csv";
    if (!existsSync(invoicePath)) return;

    const parsed = parseNubankCsv(readFileSync(invoicePath, "utf-8"));
    const importable = parsed.transactions.filter((tx) => !tx.isPayment);

    expect(parsed.warnings).toEqual([]);
    expect(
      importable.filter(
        (tx) => tx.date === "2026-09-22" && tx.description === "Uber - NuPay" && tx.amountCents === 795
      )
    ).toHaveLength(2);

    const hashes = hashesFor(readFileSync(invoicePath, "utf-8"));
    expect(new Set(hashes).size).toBeLessThan(hashes.length);
    expect(new Set(assignUniqueDedupHashes(hashes)).size).toBe(hashes.length);
  });
});
