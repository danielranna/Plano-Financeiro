import { ITEM_UNITS } from "@/lib/purchases/catalog";
import { compareKey } from "@/lib/purchases/prices";
import { parseMoneyInputToCents } from "@/lib/utils";

export interface ReceiptCatalogProduct {
  name: string;
  brands: string[];
}

export type ReceiptStatus = "entendeu" | "revisar";

export interface ReceiptLine {
  code: string;
  raw: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  productName: string;
  brand: string;
  note: string;
  status: ReceiptStatus;
}

export interface ParsedReceipt {
  storeName: string | null;
  purchasedAt: string | null;
  totalCents: number | null;
  lines: ReceiptLine[];
  warnings: string[];
}

interface ProductRule {
  phrase: string[];
  name: string;
  absorb: Record<string, string | null>;
}

const NOISE = new Set(["PC", "PT", "FR", "PET", "FD", "UN", "KG", "ML", "L", "G", "T1", "T2", "AE", "PCT"]);

const PRODUCTS: ProductRule[] = [
  { phrase: ["FILE", "PEITO"], name: "Filé de peito", absorb: { FGO: "de frango", FRANGO: "de frango" } },
  { phrase: ["MAC", "INST"], name: "Macarrão instantâneo", absorb: {} },
  { phrase: ["TOALHA", "PAPEL"], name: "Toalha de papel", absorb: {} },
  { phrase: ["LENCO", "UMED"], name: "Lenço umedecido", absorb: {} },
  { phrase: ["AP", "BARBEAR"], name: "Aparelho de barbear", absorb: {} },
  { phrase: ["ESP", "BARBEAR"], name: "Espuma de barbear", absorb: {} },
  { phrase: ["PAPEL", "HIG"], name: "Papel higiênico", absorb: {} },
  { phrase: ["CR", "DENTAL"], name: "Creme dental", absorb: {} },
  { phrase: ["MOLHO", "TOM"], name: "Molho de tomate", absorb: {} },
  { phrase: ["EXT", "TOMATE"], name: "Extrato de tomate", absorb: {} },
  { phrase: ["LIMP", "M", "USO"], name: "Limpador multiuso", absorb: {} },
  { phrase: ["LIMP", "PERF"], name: "Limpador perfumado", absorb: {} },
  { phrase: ["AGUA", "SANITARIA"], name: "Água sanitária", absorb: {} },
  { phrase: ["OLEO", "SOJA"], name: "Óleo de soja", absorb: {} },
  { phrase: ["BATATA", "DOCE"], name: "Batata doce", absorb: {} },
  { phrase: ["SABAO", "PO"], name: "Sabão em pó", absorb: {} },
  { phrase: ["FEIJAO"], name: "Feijão", absorb: { CARIOCA: "carioca", PRETO: "preto" } },
  { phrase: ["ACUCAR"], name: "Açúcar", absorb: { CRISTAL: "cristal", REFINADO: "refinado" } },
  { phrase: ["MASSA"], name: "Massa", absorb: { SEMOL: "sêmola", SEMOLA: "sêmola" } },
  { phrase: ["ARROZ"], name: "Arroz", absorb: {} },
  { phrase: ["DETERGENTE"], name: "Detergente", absorb: {} },
  { phrase: ["MANTEIGA"], name: "Manteiga", absorb: {} },
  { phrase: ["CAFE"], name: "Café", absorb: {} },
  { phrase: ["QUEIJO"], name: "Queijo", absorb: { HUSS: "mussarela", MUSS: "mussarela", FAT: null, FATIADO: null } },
  { phrase: ["SALG"], name: "Salgadinho", absorb: {} },
  { phrase: ["INSET"], name: "Inseticida", absorb: {} },
];

const BRANDS: Array<{ phrase: string[]; name: string; sure: boolean }> = [
  { phrase: ["MOINHO", "FINO"], name: "Moinho Fino", sure: true },
  { phrase: ["KI", "JOIA"], name: "Ki Joia", sure: true },
  { phrase: ["CRISTAL"], name: "Cristal", sure: true },
  { phrase: ["NISSIN"], name: "Nissin", sure: true },
  { phrase: ["GILLETTE"], name: "Gillette", sure: true },
  { phrase: ["COLGATE"], name: "Colgate", sure: true },
  { phrase: ["YPE"], name: "Ypê", sure: true },
  { phrase: ["VEJA"], name: "Veja", sure: true },
  { phrase: ["ITALAC"], name: "Italac", sure: true },
  { phrase: ["SOYA"], name: "Soya", sure: true },
  { phrase: ["SBP"], name: "SBP", sure: true },
  { phrase: ["BRILHANTE"], name: "Brilhante", sure: true },
  { phrase: ["QBOA"], name: "Qboa", sure: true },
  { phrase: ["ELEFANTE"], name: "Elefante", sure: true },
  { phrase: ["ABOVE"], name: "Above", sure: true },
  { phrase: ["POMODORO"], name: "Pomodoro", sure: true },
  { phrase: ["PERSONAL"], name: "Personal", sure: true },
  { phrase: ["PERSON"], name: "Personal", sure: true },
  { phrase: ["ITA"], name: "Italac", sure: false },
  { phrase: ["BARA"], name: "Barão", sure: false },
  { phrase: ["PIQUITUC"], name: "Piquitucho", sure: false },
  { phrase: ["MAXIM"], name: "Maxim", sure: false },
  { phrase: ["UNIAO"], name: "União", sure: false },
  { phrase: ["TAI"], name: "Tai", sure: false },
];

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

function tokenize(description: string): string[] {
  return fold(description)
    .split(/[^A-Z0-9]+/)
    .filter((token) => token && !NOISE.has(token) && !/^\d+([GML]|KG|ML)?$/.test(token));
}

function findPhrase(tokens: string[], phrase: string[]): number {
  for (let index = 0; index <= tokens.length - phrase.length; index += 1) {
    if (phrase.every((part, offset) => tokens[index + offset] === part)) return index;
  }
  return -1;
}

function withoutPhrase(tokens: string[], index: number, size: number): string[] {
  return tokens.filter((_, tokenIndex) => tokenIndex < index || tokenIndex >= index + size);
}

function catalogPhrase(name: string): string[] {
  return tokenize(name);
}

function interpretDescription(
  description: string,
  catalog: ReceiptCatalogProduct[]
): Pick<ReceiptLine, "productName" | "brand" | "note" | "status"> {
  let tokens = tokenize(description);
  const catalogProducts = [...catalog].sort(
    (a, b) => catalogPhrase(b.name).length - catalogPhrase(a.name).length
  );

  let productName = "";
  let absorb: Record<string, string | null> = {};
  const catalogHit = catalogProducts.find((product) => findPhrase(tokens, catalogPhrase(product.name)) >= 0);
  const dictionaryHit = PRODUCTS.find((product) => findPhrase(tokens, product.phrase) >= 0);

  if (catalogHit && (!dictionaryHit || catalogPhrase(catalogHit.name).length >= dictionaryHit.phrase.length)) {
    const phrase = catalogPhrase(catalogHit.name);
    tokens = withoutPhrase(tokens, findPhrase(tokens, phrase), phrase.length);
    productName = catalogHit.name;
    absorb = dictionaryHit && dictionaryHit.phrase[0] === phrase[0] ? dictionaryHit.absorb : {};
  } else if (dictionaryHit) {
    tokens = withoutPhrase(tokens, findPhrase(tokens, dictionaryHit.phrase), dictionaryHit.phrase.length);
    productName = dictionaryHit.name;
    absorb = dictionaryHit.absorb;
  }

  const suffixes: string[] = [];
  tokens = tokens.filter((token) => {
    if (!(token in absorb)) return true;
    const suffix = absorb[token];
    if (suffix) suffixes.push(suffix);
    return false;
  });
  if (suffixes.length > 0 && productName) productName = `${productName} ${suffixes.join(" ")}`;

  const catalogBrands = catalog.flatMap((product) =>
    product.brands.map((brand) => ({ phrase: catalogPhrase(brand), name: brand, sure: true }))
  );
  const brandRules = [...catalogBrands, ...BRANDS].sort((a, b) => b.phrase.length - a.phrase.length);
  const brandHit = brandRules.find((brand) => brand.phrase.length > 0 && findPhrase(tokens, brand.phrase) >= 0);

  let brand = "";
  let brandSure = true;
  if (brandHit) {
    tokens = withoutPhrase(tokens, findPhrase(tokens, brandHit.phrase), brandHit.phrase.length);
    brand = brandHit.name;
    brandSure = brandHit.sure;
  }

  if (!productName) {
    return {
      productName: description.trim(),
      brand,
      note: "Não reconheci o produto. Ajuste o nome.",
      status: "revisar",
    };
  }

  if (tokens.length > 0) {
    return {
      productName,
      brand,
      note: `Não entendi: ${tokens.join(" ")}`,
      status: "revisar",
    };
  }

  if (brand && !brandSure) {
    return {
      productName,
      brand,
      note: `Marca chuteada a partir do que veio cortado na nota. Confira.`,
      status: "revisar",
    };
  }

  return { productName, brand, note: "", status: "entendeu" };
}

function parseDecimal(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const normalized = trimmed.includes(",") ? trimmed.replace(/\./g, "").replace(",", ".") : trimmed;
  const amount = Number.parseFloat(normalized);
  return Number.isFinite(amount) ? amount : 0;
}

function parseUnit(value: string): string {
  const unit = value.trim().toLowerCase();
  if ((ITEM_UNITS as readonly string[]).includes(unit)) return unit;
  if (unit === "unid" || unit === "und") return "un";
  return "un";
}

function parsePurchasedAt(markdown: string): string | null {
  const match = /Data\s*\/\s*Hora:[^\d]*(\d{2})\/(\d{2})\/(\d{2,4})/i.exec(markdown);
  if (!match) return null;
  const [, day, month, yearText] = match;
  const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
  return `${year}-${month}-${day}`;
}

function field(markdown: string, label: string): string | null {
  const match = new RegExp(`${label}:\\*{0,2}\\s*(.+)`, "i").exec(markdown);
  const value = match?.[1]?.replace(/\*+/g, "").trim();
  return value || null;
}

export function parseReceiptMarkdown(markdown: string, catalog: ReceiptCatalogProduct[] = []): ParsedReceipt {
  const warnings: string[] = [];
  const rawLines: Array<Omit<ReceiptLine, "productName" | "brand" | "note" | "status">> = [];

  for (const line of markdown.split(/\r?\n/)) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length < 8 || !/^\d+$/.test(cells[1] ?? "")) continue;
    const quantity = parseDecimal(cells[4] ?? "");
    const unitPriceCents = parseMoneyInputToCents(cells[6] ?? "");
    if (quantity <= 0) continue;
    rawLines.push({
      code: cells[2] ?? "",
      raw: cells[3] ?? "",
      quantity,
      unit: parseUnit(cells[5] ?? ""),
      unitPriceCents,
    });
  }

  if (rawLines.length === 0) {
    warnings.push("Não encontrei a tabela de itens. Cole o markdown da nota, com a tabela de descrição, quantidade e preço.");
  }

  const merged = new Map<string, (typeof rawLines)[number]>();
  for (const line of rawLines) {
    const key = `${compareKey(line.raw)}|${line.unit}|${line.unitPriceCents}`;
    const current = merged.get(key);
    if (current) current.quantity += line.quantity;
    else merged.set(key, { ...line });
  }

  const lines: ReceiptLine[] = [...merged.values()].map((line) => ({
    ...line,
    ...interpretDescription(line.raw, catalog),
  }));

  const totalText = field(markdown, "Valor a Pagar");
  const totalCents = totalText ? parseMoneyInputToCents(totalText.replace(/^R\$\s*/i, "")) : null;
  const itemsCents = lines.reduce((sum, line) => sum + Math.round(line.quantity * line.unitPriceCents), 0);
  if (totalCents != null && lines.length > 0 && Math.abs(itemsCents - totalCents) > 1) {
    warnings.push("A soma dos itens lidos não bate com o valor a pagar da nota. Confira as linhas.");
  }

  return {
    storeName: field(markdown, "Empresa"),
    purchasedAt: parsePurchasedAt(markdown),
    totalCents,
    lines,
    warnings,
  };
}
