import { createRequire } from "node:module";
import path from "node:path";
import { parseNfceText, type ParsedReceipt, type ReceiptCatalogProduct } from "@/lib/purchases/receipt";

type PdfParse = (buffer: Buffer) => Promise<{ text?: string }>;

function loadPdfParse(): PdfParse {
  const require = createRequire(path.join(process.cwd(), "package.json"));
  const loaded = require("pdf-parse") as PdfParse | { default: PdfParse };
  return typeof loaded === "function" ? loaded : loaded.default;
}

export async function parseNfcePdf(
  buffer: Buffer,
  catalog: ReceiptCatalogProduct[] = []
): Promise<ParsedReceipt> {
  const pdfParse = loadPdfParse();
  const data = await pdfParse(buffer);
  return parseNfceText(data.text ?? "", catalog);
}
