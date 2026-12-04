import fs from "node:fs";
import path from "node:path";
import { parseNfceText, type ParsedReceipt, type ReceiptCatalogProduct } from "@/lib/purchases/receipt";

type PdfParse = (buffer: Buffer) => Promise<{ text?: string }>;

export const PDF_READER_VERSION = "vendor-2";

function nativeRequire(fromFile: string): (id: string) => unknown {
  const builtin = (
    process as NodeJS.Process & {
      getBuiltinModule?: (name: string) => {
        createRequire: (filename: string) => (id: string) => unknown;
      };
    }
  ).getBuiltinModule?.("node:module");
  if (!builtin?.createRequire) {
    throw new Error("Este servidor não expõe o carregador nativo de módulos");
  }
  return builtin.createRequire(fromFile);
}

export function findPdfParseFile(): string {
  const candidates = [
    path.join(process.cwd(), "vendor", "pdf-parse", "lib", "pdf-parse.js"),
    path.join(process.cwd(), "node_modules", "pdf-parse", "lib", "pdf-parse.js"),
    "/var/task/vendor/pdf-parse/lib/pdf-parse.js",
    "/var/task/node_modules/pdf-parse/lib/pdf-parse.js",
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(`O leitor de PDF não está no servidor (${PDF_READER_VERSION}). Procurei em: ${candidates.join(" | ")}`);
  }
  return found;
}

function loadPdfParse(): PdfParse {
  const entry = findPdfParseFile();
  const loaded = nativeRequire(entry)(entry);
  if (typeof loaded === "function") return loaded as PdfParse;
  if (loaded && typeof loaded === "object" && typeof (loaded as { default?: unknown }).default === "function") {
    return (loaded as { default: PdfParse }).default;
  }
  throw new Error(`O leitor de PDF em ${entry} não é uma função (${PDF_READER_VERSION})`);
}

export async function parseNfcePdf(
  buffer: Buffer,
  catalog: ReceiptCatalogProduct[] = []
): Promise<ParsedReceipt> {
  const data = await loadPdfParse()(buffer);
  return parseNfceText(data.text ?? "", catalog);
}
