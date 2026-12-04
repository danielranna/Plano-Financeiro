import fs from "node:fs";
import path from "node:path";
import { parseNfceText, type ParsedReceipt, type ReceiptCatalogProduct } from "@/lib/purchases/receipt";

type PdfParse = (buffer: Buffer) => Promise<{ text?: string }>;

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

function findPdfParseFile(): string {
  const roots = [
    path.join(process.cwd(), "node_modules", "pdf-parse"),
    path.join(process.cwd(), ".next", "server", "node_modules", "pdf-parse"),
    "/var/task/node_modules/pdf-parse",
  ];
  const names = ["lib/pdf-parse.js", "index.js"];
  for (const root of roots) {
    for (const name of names) {
      const candidate = path.join(root, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error(`O leitor de PDF não está no servidor. Procurei em: ${roots.join(" | ")}`);
}

function loadPdfParse(): PdfParse {
  const entry = findPdfParseFile();
  const loaded = nativeRequire(entry)(entry);
  if (typeof loaded === "function") return loaded as PdfParse;
  if (loaded && typeof loaded === "object" && typeof (loaded as { default?: unknown }).default === "function") {
    return (loaded as { default: PdfParse }).default;
  }
  throw new Error(`O leitor de PDF em ${entry} não é uma função`);
}

export async function parseNfcePdf(
  buffer: Buffer,
  catalog: ReceiptCatalogProduct[] = []
): Promise<ParsedReceipt> {
  const text = await loadPdfParse()(buffer);
  return parseNfceText(text.text ?? "", catalog);
}
