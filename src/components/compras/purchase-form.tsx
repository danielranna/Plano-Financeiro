"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deletePurchaseDetail, savePurchaseDetail } from "@/lib/actions/purchases";
import {
  ITEM_UNITS,
  PRODUCT_CATEGORIES,
  STORE_TYPES,
  suggestStoreName,
} from "@/lib/purchases/catalog";
import { lineTotalCents, statementDifferenceCents } from "@/lib/purchases/prices";
import type { PurchaseFormItem, PurchaseFormValue } from "@/lib/purchases/form";
import { formatCurrency, parseMoneyInputToCents } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface PurchaseFormTransaction {
  id: string;
  description: string;
  transactionDate: string;
  amountCents: number;
  accountName: string | null;
  cardName: string | null;
}

function parseDecimal(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const amount = Number.parseFloat(normalized);
  return Number.isFinite(amount) ? amount : null;
}

function emptyItem(): PurchaseFormItem {
  return {
    key: crypto.randomUUID(),
    name: "",
    categorySlug: "mantimentos",
    quantity: "1",
    unit: "un",
    unitPrice: "",
  };
}

export function PurchaseForm({
  transaction,
  initial,
  stores,
  existing,
}: {
  transaction: PurchaseFormTransaction;
  initial: PurchaseFormValue | null;
  stores: Array<{ name: string; storeType: string; city: string | null }>;
  existing: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [storeName, setStoreName] = useState(
    initial?.storeName || suggestStoreName(transaction.description)
  );
  const [storeType, setStoreType] = useState(initial?.storeType || "supermercado");
  const [city, setCity] = useState(initial?.city || "");
  const [purchasedAt, setPurchasedAt] = useState(initial?.purchasedAt || transaction.transactionDate.slice(0, 10));
  const [notes, setNotes] = useState(initial?.notes || "");
  const [items, setItems] = useState<PurchaseFormItem[]>(
    initial?.items.length ? initial.items : [emptyItem()]
  );

  const totals = useMemo(() => {
    const rows = items.map((item) => {
      const quantity = parseDecimal(item.quantity);
      const unitPriceCents = item.unitPrice.trim() ? parseMoneyInputToCents(item.unitPrice) : null;
      const total =
        quantity != null && quantity > 0 && unitPriceCents != null
          ? lineTotalCents(quantity, unitPriceCents)
          : null;
      return total;
    });
    const itemsCents = rows.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    return {
      rows,
      itemsCents,
      difference: statementDifferenceCents(transaction.amountCents, itemsCents),
    };
  }, [items, transaction.amountCents]);

  function updateItem(key: string, patch: Partial<PurchaseFormItem>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function applyKnownStore() {
    const match = stores.find((store) => store.name.localeCompare(storeName.trim(), "pt-BR", { sensitivity: "accent" }) === 0);
    if (!match) return;
    setStoreType(match.storeType);
    if (match.city && !city.trim()) setCity(match.city);
  }

  function handleSave() {
    startTransition(async () => {
      try {
        const draft = items
          .map((item) => ({
            name: item.name,
            categorySlug: item.categorySlug,
            quantity: parseDecimal(item.quantity) ?? 0,
            unit: item.unit,
            unitPriceCents: parseMoneyInputToCents(item.unitPrice),
          }))
          .filter((item) => item.name.trim());

        await savePurchaseDetail({
          transactionId: transaction.id,
          storeName,
          storeType,
          city,
          purchasedAt,
          notes,
          items: draft,
        });
        toast.success("Compra detalhada");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao salvar");
      }
    });
  }

  function handleDelete() {
    if (!window.confirm("Apagar o detalhe desta compra?")) return;
    startTransition(async () => {
      try {
        await deletePurchaseDetail(transaction.id);
        toast.success("Detalhe apagado");
        router.push("/compras");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao apagar");
      }
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{transaction.description}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm md:grid-cols-4">
          <div>
            <p className="text-muted-foreground">Extrato</p>
            <p className="font-medium">{formatCurrency(transaction.amountCents)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Data no extrato</p>
            <p className="font-medium">{transaction.transactionDate.slice(0, 10)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Conta</p>
            <p className="font-medium">{transaction.accountName ?? "—"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Cartão</p>
            <p className="font-medium">{transaction.cardName ?? "—"}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Onde foi</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-4">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="store-name">Loja</Label>
            <Input
              id="store-name"
              list="known-stores"
              value={storeName}
              onChange={(event) => setStoreName(event.target.value)}
              onBlur={applyKnownStore}
              placeholder="Nome da loja"
            />
            <datalist id="known-stores">
              {stores.map((store) => (
                <option key={store.name} value={store.name} />
              ))}
            </datalist>
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-type">Tipo</Label>
            <select
              id="store-type"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={storeType}
              onChange={(event) => setStoreType(event.target.value)}
            >
              {STORE_TYPES.map((type) => (
                <option key={type.slug} value={type.slug}>
                  {type.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="city">Cidade</Label>
            <Input id="city" value={city} onChange={(event) => setCity(event.target.value)} placeholder="Opcional" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="purchased-at">Data da compra</Label>
            <Input
              id="purchased-at"
              type="date"
              value={purchasedAt}
              onChange={(event) => setPurchasedAt(event.target.value)}
            />
          </div>
          <div className="space-y-2 md:col-span-3">
            <Label htmlFor="notes">Observação</Label>
            <Input
              id="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Opcional"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>Itens</CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Soma {formatCurrency(totals.itemsCents)}</span>
            {totals.difference === 0 ? (
              <Badge variant="success">fecha com o extrato</Badge>
            ) : (
              <Badge variant="warning">
                {totals.difference > 0 ? "sobra" : "falta"} {formatCurrency(Math.abs(totals.difference))}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.map((item, index) => (
            <div key={item.key} className="rounded-lg border p-3">
              <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>Item {index + 1}</span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-destructive"
                  onClick={() => setItems((current) => current.filter((row) => row.key !== item.key))}
                >
                  <Trash2 className="size-3.5" />
                  Tirar
                </button>
              </div>
              <div className="grid gap-2 md:grid-cols-12">
                <Input
                  className="md:col-span-4"
                  placeholder="Produto"
                  value={item.name}
                  onChange={(event) => updateItem(item.key, { name: event.target.value })}
                />
                <select
                  aria-label="Categoria do produto"
                  className="flex h-10 rounded-md border border-input bg-background px-3 text-sm md:col-span-2"
                  value={item.categorySlug}
                  onChange={(event) => updateItem(item.key, { categorySlug: event.target.value })}
                >
                  {PRODUCT_CATEGORIES.map((category) => (
                    <option key={category.slug} value={category.slug}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <Input
                  className="md:col-span-1"
                  inputMode="decimal"
                  placeholder="Qtd"
                  value={item.quantity}
                  onChange={(event) => updateItem(item.key, { quantity: event.target.value })}
                />
                <select
                  aria-label="Unidade"
                  className="flex h-10 rounded-md border border-input bg-background px-3 text-sm md:col-span-1"
                  value={item.unit}
                  onChange={(event) => updateItem(item.key, { unit: event.target.value })}
                >
                  {ITEM_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
                <Input
                  className="md:col-span-2"
                  inputMode="decimal"
                  placeholder="Preço un."
                  value={item.unitPrice}
                  onChange={(event) => updateItem(item.key, { unitPrice: event.target.value })}
                />
                <div className="flex h-10 items-center text-sm font-medium md:col-span-2 md:justify-end">
                  {totals.rows[index] == null ? "—" : formatCurrency(totals.rows[index]!)}
                </div>
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" onClick={() => setItems((current) => [...current, emptyItem()])}>
            <Plus />
            Adicionar item
          </Button>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={handleSave} disabled={pending}>
          Salvar detalhe
        </Button>
        {existing ? (
          <Button type="button" variant="outline" onClick={handleDelete} disabled={pending}>
            Apagar detalhe
          </Button>
        ) : null}
      </div>
    </div>
  );
}
