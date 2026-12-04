import { parseNfceText, type ParsedReceipt, type ReceiptCatalogProduct } from "@/lib/purchases/receipt";

export async function parseNfcePdf(
  buffer: Buffer,
  catalog: ReceiptCatalogProduct[] = []
): Promise<ParsedReceipt> {
  const pdfParse = (await import("pdf-parse")).default;
  const data = await pdfParse(buffer);
  return parseNfceText(data.text ?? "", catalog);
}
