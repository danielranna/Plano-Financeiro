import { spawn } from "node:child_process";
import fs from "node:fs";
import { writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseNfceText, type ParsedReceipt, type ReceiptCatalogProduct } from "@/lib/purchases/receipt";

const READER_SOURCE = `
const pdfParse = require(process.env.PDF_PARSE_ENTRY);
const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("end", () => {
  Promise.resolve()
    .then(() => pdfParse(Buffer.concat(chunks)))
    .then((data) => {
      process.stdout.write(data && data.text ? data.text : "");
    })
    .catch((error) => {
      process.stderr.write(error && error.stack ? error.stack : String(error));
      process.exit(1);
    });
});
process.stdin.on("error", (error) => {
  process.stderr.write(error && error.stack ? error.stack : String(error));
  process.exit(1);
});
`;

function pdfParseEntry(): string {
  const candidates = [
    path.join(process.cwd(), "node_modules", "pdf-parse", "index.js"),
    path.join(process.cwd(), "node_modules", "pdf-parse", "lib", "pdf-parse.js"),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("O leitor de PDF não foi publicado com o servidor");
  }
  return found;
}

async function readerScript(): Promise<string> {
  const file = path.join(os.tmpdir(), "plano-financeiro-read-pdf.cjs");
  await writeFile(file, READER_SOURCE);
  return file;
}

function readPdfText(buffer: Buffer): Promise<string> {
  return readerScript().then(
    (script) =>
      new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [script], {
          cwd: process.cwd(),
          env: { ...process.env, PDF_PARSE_ENTRY: pdfParseEntry() },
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
      })
  );
}

export async function parseNfcePdf(
  buffer: Buffer,
  catalog: ReceiptCatalogProduct[] = []
): Promise<ParsedReceipt> {
  const text = await readPdfText(buffer);
  return parseNfceText(text, catalog);
}
