import { compareKey } from "@/lib/purchases/prices";

export interface ProductIdentity {
  id: string;
  name: string;
  key: string;
  aliasKeys: string[];
}

export interface ProductGroupSuggestion {
  key: string;
  name: string;
  productIds: string[];
}

const GENERIC_TOKEN = new Set(["com", "sem", "tipo", "extra", "mini", "light", "zero", "kit"]);

function titleFromKey(key: string): string {
  return key
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function scoreKey(receiptKey: string, candidateKey: string): number {
  if (!receiptKey || !candidateKey || candidateKey.length < 3) return 0;
  if (receiptKey === candidateKey) return 1000 + candidateKey.length;
  if (receiptKey.startsWith(`${candidateKey} `)) return 500 + candidateKey.length;
  return 0;
}

/** Liga o nome da nota a um produto já cadastrado. Empate entre dois produtos não liga sozinho. */
export function matchProduct(receiptName: string, products: ProductIdentity[]): ProductIdentity | null {
  const receiptKey = compareKey(receiptName);
  if (!receiptKey) return null;

  let best: ProductIdentity | null = null;
  let bestScore = 0;
  let tied = false;

  for (const product of products) {
    const score = Math.max(scoreKey(receiptKey, product.key), ...product.aliasKeys.map((alias) => scoreKey(receiptKey, alias)));
    if (score === 0) continue;
    if (score > bestScore) {
      best = product;
      bestScore = score;
      tied = false;
    } else if (score === bestScore && product.id !== best?.id) {
      tied = true;
    }
  }

  return tied ? null : best;
}

function commonPrefix(keys: string[]): string {
  const parts = keys.map((key) => key.split(" ").filter(Boolean));
  if (parts.length < 2 || parts.some((part) => part.length === 0)) return "";
  const shared: string[] = [];
  const shortest = Math.min(...parts.map((part) => part.length));
  for (let index = 0; index < shortest; index += 1) {
    const token = parts[0][index];
    if (!parts.every((part) => part[index] === token)) break;
    shared.push(token);
  }
  if (shared.length > 0) return shared.join(" ");
  const first = parts[0][0];
  if (first.length >= 3 && !GENERIC_TOKEN.has(first) && parts.every((part) => part[0] === first)) return first;
  return "";
}

/** Sugere juntar cadastros cujo nome da nota começa igual, como ovo vermelho e ovo branco. */
export function suggestProductGroups(
  products: Array<{ id: string; name: string }>
): ProductGroupSuggestion[] {
  const keyed = products
    .map((product) => ({ ...product, key: compareKey(product.name) }))
    .filter((product) => product.key);
  const groups = new Map<string, typeof keyed>();

  for (const product of keyed) {
    for (const other of keyed) {
      if (other.id === product.id) continue;
      const prefix = commonPrefix([product.key, other.key]);
      if (!prefix || GENERIC_TOKEN.has(prefix.split(" ")[0] ?? "")) continue;
      const list = groups.get(prefix) ?? [];
      if (!list.some((item) => item.id === product.id)) list.push(product);
      if (!list.some((item) => item.id === other.id)) list.push(other);
      groups.set(prefix, list);
    }
  }

  const used = new Set<string>();
  return [...groups.entries()]
    .sort((a, b) => b[0].length - a[0].length)
    .flatMap(([key, members]) => {
      const fresh = members.filter((member) => !used.has(member.id));
      if (fresh.length < 2) return [];
      fresh.forEach((member) => used.add(member.id));
      const named = fresh.find((member) => member.key === key);
      return [{ key, name: named?.name ?? titleFromKey(key), productIds: fresh.map((member) => member.id) }];
    });
}
