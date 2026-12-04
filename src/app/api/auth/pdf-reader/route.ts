import { PDF_READER_VERSION, findPdfParseFile } from "@/lib/purchases/nfce-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const entry = findPdfParseFile();
    return Response.json({ ok: true, version: PDF_READER_VERSION, entry });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao localizar o leitor de PDF";
    return Response.json({ ok: false, version: PDF_READER_VERSION, message }, { status: 500 });
  }
}
