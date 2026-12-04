import { spawn } from "node:child_process";
import path from "node:path";
import { parseNfceText, type ParsedReceipt, type ReceiptCatalogProduct } from "@/lib/purchases/receipt";

function readPdfText(buffer: Buffer): Promise<string> {
  const script = path.join(process.cwd(), "scripts", "read-pdf-text.cjs");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      cwd: process.cwd(),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", (error) => reject(error));
    child.on("close", (code) => {
      if (code !== 0) {
        const detail = Buffer.concat(err).toString("utf8").trim();
        reject(new Error(detail || "Não consegui ler o PDF da nota"));
        return;
      }
      resolve(Buffer.concat(out).toString("utf8"));
    });
    child.stdin.write(buffer);
    child.stdin.end();
  });
}

export async function parseNfcePdf(
  buffer: Buffer,
  catalog: ReceiptCatalogProduct[] = []
): Promise<ParsedReceipt> {
  const text = await readPdfText(buffer);
  return parseNfceText(text, catalog);
}
