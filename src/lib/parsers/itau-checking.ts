import { parseBrazilianAmount } from "@/lib/parsers/amount";
import { merchantKeyFromDescription } from "@/lib/merchants/normalize";
import type { ParseResult, ParsedTransaction } from "@/types/database";

const DATE_LINE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const MONEY_LINE = /^-?\d{1,3}(?:\.\d{3})*,\d{2}$/;

const LAUNCH_TYPES = [
  "ESTORNO DE COMPRA DÉBITO",
  "ESTORNO DE COMPRA",
  "PAGAMENTO DE PIX QR CODE",
  "PAGAMENTO DE CAPITALIZAÇÃO",
  "PAGAMENTO DE IMPOSTO",
  "PAGAMENTO DE SEGURO",
  "PAGAMENTO DE BOLETO",
  "DÉBITO AUTOMÁTICO",
  "COMPRA DÉBITO",
  "PIX RECEBIDO",
  "PIX ENVIADO",
  "SAÍDA",
];

function fold(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
}

function isIgnorable(line: string): boolean {
  const compact = line.replace(/\s/g, "");
  if (/^datalan[cç]amentosdescri[cç][aã]o/i.test(compact)) return true;
  if (/^lan[cç]amentos$/i.test(line)) return true;
  if (/^sa[ií]das futuras$/i.test(line)) return true;
  return false;
}

function postedSection(lines: string[]): string[] {
  const start = lines.findIndex((line) => /^lan[cç]amentos$/i.test(line));
  const from = start === -1 ? 0 : start + 1;
  const rest = lines.slice(from);
  const end = rest.findIndex((line) => /posi[cç][aã]o consolidada/i.test(line));
  return end === -1 ? rest : rest.slice(0, end);
}

function blocksFrom(lines: string[]): string[][] {
  const blocks: string[][] = [];
  let current: string[] | null = null;

  function close() {
    if (current && current.length > 0) blocks.push(current);
    current = null;
  }

  for (const line of lines) {
    if (isIgnorable(line)) {
      close();
      continue;
    }
    if (DATE_LINE.test(line)) {
      close();
      current = [line];
      continue;
    }
    if (current) current.push(line);
  }

  close();
  return blocks;
}

function splitLaunch(raw: string): { kind: string; description: string } {
  const compact = raw.replace(/\s+/g, " ").trim();
  const folded = fold(compact);

  for (const kind of LAUNCH_TYPES) {
    const kindFolded = fold(kind);
    if (!folded.startsWith(kindFolded)) continue;
    const description = compact.slice(kind.length).trim();
    return { kind, description };
  }

  return { kind: "LANÇAMENTO", description: compact };
}

function parseBlock(block: string[]): ParsedTransaction | null {
  const dateMatch = block[0]?.match(DATE_LINE);
  if (!dateMatch) return null;

  const rest = block.slice(1);
  const amountIndex = rest.findLastIndex((line) => MONEY_LINE.test(line));
  if (amountIndex === -1) return null;

  const text = rest
    .filter((line, index) => index !== amountIndex && !MONEY_LINE.test(line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return null;

  let amountCents: number;
  try {
    amountCents = parseBrazilianAmount(rest[amountIndex]);
  } catch {
    return null;
  }

  const { kind, description } = splitLaunch(text);
  const detail = description || kind;
  const isInflow = amountCents > 0 || /PIX RECEBIDO|ESTORNO/i.test(kind);
  const isInvoicePayment = /fatura/i.test(detail);
  const shown =
    kind === "COMPRA DÉBITO" ? detail : `${kind} ${detail}`.replace(/\s+/g, " ").trim();
  const date = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;

  return {
    date,
    description: shown,
    merchantKey: merchantKeyFromDescription(shown),
    amountCents: Math.abs(amountCents),
    installmentCurrent: null,
    installmentTotal: null,
    isPayment: isInflow || isInvoicePayment,
    isIof: /iof/i.test(detail),
    referenceMonth: date.slice(0, 7),
  };
}

function extractReferenceMonth(text: string, transactions: ParsedTransaction[]): string | undefined {
  const period = text.match(/at[eé]\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (period) return `${period[3]}-${period[2]}`;
  return transactions[0]?.referenceMonth;
}

export function parseItauCheckingText(text: string): ParseResult {
  const warnings: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const transactions = blocksFrom(postedSection(lines))
    .map(parseBlock)
    .filter((tx): tx is ParsedTransaction => tx !== null);

  const importable = transactions.filter((tx) => !tx.isPayment);
  if (transactions.length === 0) {
    warnings.push("Nenhum lançamento encontrado no extrato. Verifique se o PDF é o da conta corrente.");
  } else {
    const ignored = transactions.length - importable.length;
    if (ignored > 0) {
      warnings.push(
        `${ignored} entrada(s) ou pagamento(s) de fatura ficam de fora, para não contar de novo o que já está no cartão.`
      );
    }
    warnings.push("Lançamentos futuros ficam de fora até aparecerem no extrato.");
  }

  return {
    transactions,
    installmentProjections: [],
    referenceMonth: extractReferenceMonth(text, importable),
    warnings,
  };
}

export async function parseItauCheckingPdf(buffer: Buffer): Promise<ParseResult> {
  const pdfParse = (await import("pdf-parse")).default;
  const data = await pdfParse(buffer);
  return parseItauCheckingText(data.text);
}
