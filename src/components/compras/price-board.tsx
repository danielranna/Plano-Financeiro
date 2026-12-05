"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { productCategoryBySlug } from "@/lib/purchases/catalog";
import { compareKey, formatIsoDate, priceGroups, type PricePurchase } from "@/lib/purchases/prices";
import { formatCurrency } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function PriceBoard({
  purchases,
  categories,
}: {
  purchases: PricePurchase[];
  categories: Array<{ id: string; name: string }>;
}) {
  function categoryName(slug: string) {
    return (
      categories.find((category) => category.id === slug || category.name === slug)?.name ??
      productCategoryBySlug(slug).name
    );
  }
  const [query, setQuery] = useState("");
  const [storeId, setStoreId] = useState("todas");

  const stores = useMemo(() => {
    const map = new Map<string, string>();
    for (const purchase of purchases) map.set(purchase.storeId, purchase.storeName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [purchases]);

  const groups = useMemo(() => {
    const filtered =
      storeId === "todas" ? purchases : purchases.filter((purchase) => purchase.storeId === storeId);
    const needle = compareKey(query);
    return priceGroups(filtered).filter((group) => {
      if (!needle) return group.points.length > 1;
      return (
        group.key.includes(needle) ||
        compareKey(group.name).includes(needle) ||
        group.points.some((point) => compareKey(point.name).includes(needle))
      );
    });
  }, [purchases, query, storeId]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-[1fr_240px]">
        <div className="space-y-2">
          <Label htmlFor="price-query">Produto</Label>
          <Input
            id="price-query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ex.: feijão"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="price-store">Loja</Label>
          <select
            id="price-store"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={storeId}
            onChange={(event) => setStoreId(event.target.value)}
          >
            <option value="todas">Todas as lojas</option>
            {stores.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {query
            ? "Nenhum item com esse nome."
            : "Quando o mesmo produto aparecer em mais de uma compra, marcas e lojas ficam aqui. Busque um nome para ver um preço avulso."}
        </p>
      ) : null}

      <div className="space-y-4">
        {groups.map((group) => (
          <article key={group.key} className="rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-xl font-semibold">{group.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {categoryName(group.category.slug)} · por {group.unit}
                  {group.points.length > 1
                    ? ` · de ${formatCurrency(group.cheapestCents)} a ${formatCurrency(group.highestCents)}`
                    : ""}
                </p>
              </div>
              <div className="text-right text-sm">
                <p>
                  Gasto <span className="font-medium tabular-nums">{formatCurrency(group.spentCents)}</span>
                </p>
                <p className="text-muted-foreground">
                  Menor preço <span className="tabular-nums">{formatCurrency(group.cheapestCents)}</span>
                </p>
              </div>
            </div>
            <ul className="mt-4 divide-y">
              {group.points.map((point) => {
                const cheapest =
                  point.unit === group.unit &&
                  point.unitPriceCents === group.cheapestCents &&
                  group.points.length > 1;
                return (
                  <li key={point.itemId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <Link href={`/compras/${point.transactionId}`} className="hover:underline">
                      {formatIsoDate(point.date)} · {point.storeName}
                      {point.name !== group.name ? ` · ${point.name}` : ""} · {point.brand ?? "sem marca"}
                      {point.quantity !== 1 ? ` · ${point.quantity} ${point.unit}` : ""}
                    </Link>
                    <span className="tabular-nums">
                      {formatCurrency(point.unitPriceCents)}
                      <span className="text-muted-foreground"> / {point.unit}</span>
                      {cheapest ? (
                        <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
                          menor
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
