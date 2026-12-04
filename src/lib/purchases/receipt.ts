import { ITEM_UNITS } from "@/lib/purchases/catalog";
import { compareKey, lineTotalCents } from "@/lib/purchases/prices";
import { formatCurrency, parseMoneyInputToCents } from "@/lib/utils";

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
  city: string | null;
  purchasedAt: string | null;
  totalCents: number | null;
  discountCents: number | null;
  note: string | null;
  lines: ReceiptLine[];
  warnings: string[];
}

interface ProductRule {
  phrase: string[];
  name: string;
  absorb: Record<string, string | null>;
  brand?: string;
  brandSure?: boolean;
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
  { phrase: ["QJ", "MUSS"], name: "Queijo mussarela", absorb: { FT: null, FAT: null, FATIADO: null } },
  { phrase: ["MAIONESE"], name: "Maionese", absorb: {} },
  { phrase: ["MAIONES"], name: "Maionese", absorb: {} },
  { phrase: ["MARG"], name: "Margarina", absorb: { C: null, S: null } },
  { phrase: ["ARR"], name: "Arroz", absorb: {} },
  { phrase: ["AZEITE"], name: "Azeite", absorb: { VD: null } },
  { phrase: ["AZ"], name: "Azeite", absorb: { VD: null } },
  { phrase: ["MANT"], name: "Manteiga", absorb: { C: null, S: null } },
  { phrase: ["OL", "SJ"], name: "Óleo de soja", absorb: {} },
  { phrase: ["AC", "CRIST"], name: "Açúcar cristal", absorb: {} },
  { phrase: ["FEIJ"], name: "Feijão", absorb: { PTO: "preto", PRETO: "preto", CAR: "carioca", CARIOCA: "carioca" } },
  { phrase: ["CAFE", "M", "FINO"], name: "Café", absorb: { E: null, F: null }, brand: "Moinho Fino" },
  { phrase: ["DET"], name: "Detergente", absorb: { COCO: "coco", LIMAO: "limão", MACA: "maçã" } },
  { phrase: ["LTE", "INT"], name: "Leite integral", absorb: { C: null, T: null } },
  { phrase: ["LTE"], name: "Leite", absorb: {} },
  { phrase: ["LR"], name: "Lava-roupas", absorb: { TAM: null, FAM: null } },
  { phrase: ["AGUA", "SANIT"], name: "Água sanitária", absorb: {} },
  { phrase: ["CIF", "CREM"], name: "Limpador cremoso", absorb: { BCO: null }, brand: "Cif" },
  { phrase: ["AZULIM"], name: "Limpador multiuso", absorb: { ORIG: null }, brand: "Azulim" },
  { phrase: ["CHOC"], name: "Chocolate", absorb: { LEI: "ao leite" } },
  { phrase: ["CH", "CARIBE"], name: "Chocolate", absorb: {}, brand: "Caribe" },
  { phrase: ["OD"], name: "Desodorante", absorb: { LAV: "lavanda" } },
  { phrase: ["UVA"], name: "Uva", absorb: { VERMELH: "vermelha", S: null } },
  { phrase: ["BANANA"], name: "Banana", absorb: { NANICA: "nanica" } },
  { phrase: ["OVO"], name: "Ovo", absorb: { VERM: "vermelho", GD: null } },
  { phrase: ["MEL"], name: "Mel", absorb: { SOL: null } },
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
  { phrase: ["HEINZ"], name: "Heinz", sure: true },
  { phrase: ["QUALY"], name: "Qualy", sure: true },
  { phrase: ["GALLO"], name: "Gallo", sure: true },
  { phrase: ["LIZA"], name: "Liza", sure: true },
  { phrase: ["PIRAC"], name: "Piracanjuba", sure: true },
  { phrase: ["OMO"], name: "Omo", sure: true },
  { phrase: ["ZUPP"], name: "Zupp", sure: true },
  { phrase: ["CHOKITO"], name: "Chokito", sure: true },
  { phrase: ["NEW", "FRESH"], name: "New Fresh", sure: true },
  { phrase: ["IMPERIA"], name: "Imperial", sure: false },
  { phrase: ["CENAGGIO"], name: "Cenaggio", sure: false },
  { phrase: ["SILVESTR"], name: "Silvestre", sure: false },
  { phrase: ["M", "FINO"], name: "Moinho Fino", sure: false },
];

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

function isSizeToken(token: string): boolean {
  return /^\d+([GML]|KG|ML|LT|UN)?$/.test(token) || /^\d+X\d+([GML]|KG|ML|LT)?$/.test(token);
}

function tokenize(description: string): string[] {
  return fold(description)
    .split(/[^A-Z0-9]+/)
    .filter((token) => token && !NOISE.has(token) && !isSizeToken(token));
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
  const dictionary = [...PRODUCTS].sort(
    (a, b) => b.phrase.join("").length - a.phrase.join("").length
  );

  let productName = "";
  let absorb: Record<string, string | null> = {};
  let forcedBrand = "";
  let forcedBrandSure = true;
  const catalogHit = catalogProducts.find((product) => findPhrase(tokens, catalogPhrase(product.name)) >= 0);
  const dictionaryHit = dictionary.find((product) => findPhrase(tokens, product.phrase) >= 0);

  if (catalogHit && (!dictionaryHit || catalogPhrase(catalogHit.name).length >= dictionaryHit.phrase.length)) {
    const phrase = catalogPhrase(catalogHit.name);
    tokens = withoutPhrase(tokens, findPhrase(tokens, phrase), phrase.length);
    productName = catalogHit.name;
    absorb = dictionaryHit && dictionaryHit.phrase[0] === phrase[0] ? dictionaryHit.absorb : {};
  } else if (dictionaryHit) {
    tokens = withoutPhrase(tokens, findPhrase(tokens, dictionaryHit.phrase), dictionaryHit.phrase.length);
    productName = dictionaryHit.name;
    absorb = dictionaryHit.absorb;
    forcedBrand = dictionaryHit.brand ?? "";
    forcedBrandSure = dictionaryHit.brandSure !== false;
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
  } else if (forcedBrand) {
    brand = forcedBrand;
    brandSure = forcedBrandSure;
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
    city: null,
    purchasedAt: parsePurchasedAt(markdown),
    totalCents,
    discountCents: null,
    note: null,
    lines,
    warnings,
  };
}

function priceThatReproduces(quantity: number, totalCents: number): number {
  if (!(quantity > 0) || totalCents < 0) return 0;
  const base = Math.round(totalCents / quantity);
  for (let delta = 0; delta <= 8; delta += 1) {
    const candidates = delta === 0 ? [base] : [base - delta, base + delta];
    for (const cents of candidates) {
      if (cents >= 0 && lineTotalCents(quantity, cents) === totalCents) return cents;
    }
  }
  return Math.max(0, base);
}

const NFCE_ITEM =
  /^(\d+)(.+?)(\d+,\d{4})([A-Za-z]+)(\d{1,3}(?:\.\d{3})*,\d{2})$/;

const STORE_CHAINS: Array<{ test: RegExp; name: string }> = [
  { test: /sendas distribuidora/i, name: "Assaí" },
];

const PAYMENT_MEANS: Record<string, string> = {
  "01": "dinheiro",
  "03": "cartão de crédito",
  "04": "cartão de débito",
  "17": "PIX",
};

function moneyAfter(text: string, label: string): number | null {
  const match = new RegExp(`${label}\\s*(\\d{1,3}(?:\\.\\d{3})*,\\d{2})`, "i").exec(text);
  return match ? parseMoneyInputToCents(match[1]) : null;
}

function lineAfter(text: string, label: string): string | null {
  const match = new RegExp(`${label}\\s*\\n\\s*(.+)`, "i").exec(text);
  const value = match?.[1]?.trim();
  return value || null;
}

function titleCity(value: string): string {
  const cleaned = value.replace(/^\d+\s*-\s*/, "").trim();
  if (/^goiania$/i.test(cleaned)) return "Goiânia";
  return cleaned;
}

function nfceUnit(value: string): string {
  const unit = fold(value).toLowerCase();
  if (unit === "kg" || unit === "kgs") return "kg";
  if (unit === "g" || unit === "gr") return "g";
  if (unit === "l" || unit === "lt" || unit === "litro") return "l";
  if (unit === "ml") return "ml";
  if (unit === "pc" || unit === "pct" || unit === "pac") return "pct";
  return "un";
}

export function parseNfceText(text: string, catalog: ReceiptCatalogProduct[] = []): ParsedReceipt {
  const warnings: string[] = [];
  const rawLines: Array<{
    code: string;
    raw: string;
    quantity: number;
    unit: string;
    lineTotalCents: number;
  }> = [];

  for (const line of text.split(/\r?\n/)) {
    const match = NFCE_ITEM.exec(line.trim());
    if (!match) continue;
    const quantity = parseDecimal(match[3] ?? "");
    const lineTotal = parseMoneyInputToCents(match[5] ?? "");
    if (quantity <= 0 || lineTotal < 0) continue;
    rawLines.push({
      code: match[1] ?? "",
      raw: (match[2] ?? "").trim(),
      quantity,
      unit: nfceUnit(match[4] ?? ""),
      lineTotalCents: lineTotal,
    });
  }

  if (rawLines.length === 0) {
    warnings.push("Não encontrei os itens da NFC-e. Use o PDF da consulta da nota na SEFAZ.");
  }

  const merged = new Map<string, (typeof rawLines)[number] & { unitPriceCents: number }>();
  for (const line of rawLines) {
    const unitPriceCents = priceThatReproduces(line.quantity, line.lineTotalCents);
    const key = `${compareKey(line.raw)}|${line.unit}|${unitPriceCents}`;
    const current = merged.get(key);
    if (current) {
      current.quantity += line.quantity;
      current.lineTotalCents += line.lineTotalCents;
    } else {
      merged.set(key, { ...line, unitPriceCents });
    }
  }

  const lines: ReceiptLine[] = [...merged.values()].map((line) => {
    const unitPriceCents = priceThatReproduces(line.quantity, line.lineTotalCents);
    if (lineTotalCents(line.quantity, unitPriceCents) !== line.lineTotalCents) {
      warnings.push(`O item ${line.raw} pode divergir alguns centavos do valor da nota.`);
    }
    return {
      code: line.code,
      raw: line.raw,
      quantity: line.quantity,
      unit: line.unit,
      unitPriceCents,
      ...interpretDescription(line.raw, catalog),
    };
  });

  const legalName = lineAfter(text, "Nome / Razão Social");
  const fantasyName = lineAfter(text, "Nome Fantasia");
  const chain = STORE_CHAINS.find((entry) => entry.test.test(legalName ?? "") || entry.test.test(text));
  const storeName = chain?.name ?? fantasyName ?? legalName;
  const cityLine = lineAfter(text, "Município");
  const city = cityLine ? titleCity(cityLine) : null;

  const emission = /Data de Emiss[aã]o:?\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(text);
  const purchasedAt = emission ? `${emission[3]}-${emission[2]}-${emission[1]}` : null;
  const totalCents = moneyAfter(text, "Valor Total da NFe");
  const discountCents = moneyAfter(text, "Valor Total dos Descontos");
  const productsCents = moneyAfter(text, "Valor Total dos Produtos");

  const itemsCents = lines.reduce((sum, line) => sum + lineTotalCents(line.quantity, line.unitPriceCents), 0);
  if (productsCents != null && lines.length > 0 && Math.abs(itemsCents - productsCents) > 1) {
    warnings.push("A soma dos itens lidos não bate com o total dos produtos da nota. Confira as linhas.");
  }
  const discount = discountCents ?? 0;
  if (totalCents != null && lines.length > 0 && Math.abs(itemsCents - discount - totalCents) > 1) {
    warnings.push("A soma dos itens, com o desconto, não bate com o valor total da nota.");
  }

  const paymentCode = /Pagamento à Vista\s*(\d{2})/i.exec(text)?.[1];
  const payment = paymentCode ? PAYMENT_MEANS[paymentCode] : null;
  const noteParts = [
    fantasyName && fantasyName !== storeName ? fantasyName : null,
    discount > 0 ? `Desconto de ${formatCurrency(discount)} na nota` : null,
    payment ? `Pago no ${payment}` : null,
  ].filter(Boolean);

  return {
    storeName,
    city,
    purchasedAt,
    totalCents,
    discountCents: discount > 0 ? discount : null,
    note: noteParts.length > 0 ? noteParts.join(". ") : null,
    lines,
    warnings,
  };
}
