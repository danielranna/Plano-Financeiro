import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseNfceText, type ParsedReceipt, type ReceiptCatalogProduct } from "@/lib/purchases/receipt";

type PdfParse = (buffer: Buffer) => Promise<{ text?: string }>;

function asPdfParse(loaded: unknown): PdfParse | null {
  if (typeof loaded === "function") return loaded as PdfParse;
  if (!loaded || typeof loaded !== "object") return null;
  const record = loaded as Record<string, unknown>;
  for (const key of ["default", "PDF"]) {
    if (typeof record[key] === "function") return record[key] as PdfParse;
  }
  return null;
}

async function loadPdfParse(): Promise<PdfParse> {
  const entry = path.join(process.cwd(), "node_modules", "pdf-parse", "lib", "pdf-parse.js");
  try {
    const imported = (await import(/* webpackIgnore: true */ pathToFileURL(entry).href)) as unknown;
    const fromFile = asPdfParse(imported);
    if (fromFile) return fromFile;
  } catch {
    // O empacotador às vezes quebra o pdf-parse. O require direto do Node é o próximo passo.
  }

  const require = createRequire(path.join(process.cwd(), "package.json"));
  const specifier = ["pdf-parse", "lib", "pdf-parse.js"].join("/");
  const fromRequire = asPdfParse(require(specifier));
  if (fromRequire) return fromRequire;

  throw new Error("Não consegui carregar o leitor de PDF");
}

export async function parseNfcePdf(
  buffer: Buffer,
  catalog: ReceiptCatalogProduct[] = []
): Promise<ParsedReceipt> {
  const pdfParse = await loadPdfParse();
  const data = await pdfParse(buffer);
  return parseNfceText(data.text ?? "", catalog);
}
