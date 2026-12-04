"use server";

import { getProfile } from "@/lib/actions/profile";
import { listProducts } from "@/lib/actions/purchases";
import { parseNfcePdf } from "@/lib/purchases/nfce-pdf";
import type { ParsedReceipt } from "@/lib/purchases/receipt";

export async function parseReceiptPdf(
  formData: FormData
): Promise<{ ok: true; receipt: ParsedReceipt } | { ok: false; message: string }> {
  try {
    const profile = await getProfile();
    if (!profile) return { ok: false, message: "Não autenticado" };

    const file = formData.get("file");
    if (!(file instanceof Blob)) return { ok: false, message: "Envie o PDF da NFC-e" };
    if (file.size > 8 * 1024 * 1024) return { ok: false, message: "O PDF é grande demais" };
    const name = file instanceof File ? file.name.toLowerCase() : "";
    const type = file.type;
    if (type && type !== "application/pdf" && name && !name.endsWith(".pdf")) {
      return { ok: false, message: "Envie o PDF da consulta da NFC-e" };
    }

    const products = await listProducts();
    const parsed = await parseNfcePdf(
      Buffer.from(await file.arrayBuffer()),
      products.map((product) => ({ name: product.name, brands: product.brands }))
    );
    if (parsed.lines.length === 0) {
      return { ok: false, message: parsed.warnings[0] ?? "Não achei itens nessa nota" };
    }
    return { ok: true, receipt: parsed };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não consegui ler o PDF da nota";
    return { ok: false, message };
  }
}
