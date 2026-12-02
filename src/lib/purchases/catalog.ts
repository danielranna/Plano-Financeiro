import { stripInstallmentFromDescription } from "@/lib/parsers/installments";

export interface ProductCategory {
  slug: string;
  name: string;
  color: string;
}

export interface StoreTypeOption {
  slug: string;
  name: string;
}

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  { slug: "mantimentos", name: "Mantimentos", color: "#c4552a" },
  { slug: "carnes", name: "Carnes", color: "#8c3a3a" },
  { slug: "hortifruti", name: "Hortifruti", color: "#3d7a45" },
  { slug: "laticinios", name: "Laticínios", color: "#b8860b" },
  { slug: "limpeza", name: "Limpeza", color: "#2f6f8f" },
  { slug: "higiene", name: "Higiene", color: "#6b5b95" },
  { slug: "bebidas", name: "Bebidas", color: "#1f6b4a" },
  { slug: "lanches", name: "Lanches", color: "#b86b2a" },
  { slug: "padaria", name: "Padaria", color: "#a67c52" },
  { slug: "pet", name: "Pet", color: "#7a5c3e" },
  { slug: "outros", name: "Outros", color: "#6b6560" },
];

export const STORE_TYPES: StoreTypeOption[] = [
  { slug: "supermercado", name: "Supermercado" },
  { slug: "distribuidora", name: "Distribuidora" },
  { slug: "hortifruti", name: "Hortifruti" },
  { slug: "acougue", name: "Açougue" },
  { slug: "padaria", name: "Padaria" },
  { slug: "farmacia", name: "Farmácia" },
  { slug: "outro", name: "Outro" },
];

export const ITEM_UNITS = ["un", "kg", "g", "l", "ml", "pct"] as const;

export function productCategoryBySlug(slug: string | null | undefined): ProductCategory {
  return (
    PRODUCT_CATEGORIES.find((category) => category.slug === slug) ?? {
      slug: slug || "outros",
      name: slug || "Outros",
      color: "#6b6560",
    }
  );
}

export function storeTypeName(slug: string | null | undefined): string {
  return STORE_TYPES.find((type) => type.slug === slug)?.name ?? slug ?? "Outro";
}

const STORE_DETAIL_CATEGORY = /supermercado|padaria|mercado|hortifruti|a[cç]ougue|alimenta/i;

export function isStoreDetailCategory(name: string | null | undefined): boolean {
  return STORE_DETAIL_CATEGORY.test(name ?? "");
}

export function suggestStoreName(description: string): string {
  return stripInstallmentFromDescription(description).replace(/\s{2,}/g, " ").trim();
}
