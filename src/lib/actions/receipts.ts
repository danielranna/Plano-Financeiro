"use server";

import { getProfile } from "@/lib/actions/profile";
import { listProducts } from "@/lib/actions/purchases";
import { parseNfcePdf } from "@/lib/purchases/nfce-pdf";
import type { ParsedReceipt } from "@/lib/purchases/receipt";

export async function parseReceiptPdf(formData: FormData): Promise<ParsedReceipt> {
  const profile = await getProfile();
  if (!profile) throw new Error("Não autenticado");

  const file = formData.get("file");
  if (!(file instanceof File)) throw new Error("Envie o PDF da NFC-e");
  if (file.size > 8 * 1024 * 1024) throw new Error("O PDF é grande demais");
  const name = file.name.toLowerCase();
  if (file.type && file.type !== "application/pdf" && !name.endsWith(".pdf")) {
    throw new Error("Envie o PDF da consulta da NFC-e");
  }

  const products = await listProducts();
  const parsed = await parseNfcePdf(
    Buffer.from(await file.arrayBuffer()),
    products.map((product) => ({ name: product.name, brands: product.brands }))
  );
  if (parsed.lines.length === 0) {
    throw new Error(parsed.warnings[0] ?? "Não achei itens nessa nota");
  }
  return parsed;
}
