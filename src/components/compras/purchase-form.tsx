"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { parseReceiptPdf } from "@/lib/actions/receipts";
import { deletePurchaseDetail, savePurchaseDetail } from "@/lib/actions/purchases";
import { ITEM_UNITS, suggestStoreName } from "@/lib/purchases/catalog";
import { lineTotalCents, settledItemsCents, statementDifferenceCents } from "@/lib/purchases/prices";
import { parseReceiptMarkdown, type ParsedReceipt } from "@/lib/purchases/receipt";
import { formatQuantityInput, type PurchaseFormItem, type PurchaseFormValue } from "@/lib/purchases/form";
import { centsToMoneyInput, formatCurrency, parseMoneyInputToCents } from "@/lib/utils";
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
  categoryId: string | null;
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

function emptyItem(categoryId: string): PurchaseFormItem {
  return {
    key: crypto.randomUUID(),
    name: "",
    brand: "",
    categorySlug: categoryId,
    quantity: "1",
    unit: "un",
    unitPrice: "",
  };
}

export interface KnownProduct {
  id: string;
  name: string;
  brands: string[];
  defaultUnit: string;
}

export interface StoreBasket {
  storeName: string;
  purchasedAt: string;
  items: Array<Omit<PurchaseFormItem, "key">>;
}

export function PurchaseForm({
  transaction,
  initial,
  stores,
  categories,
  products,
  baskets,
  existing,
  initialDiscountCents = 0,
}: {
  transaction: PurchaseFormTransaction;
  initial: PurchaseFormValue | null;
  stores: Array<{ name: string; city: string | null }>;
  categories: Array<{ id: string; name: string }>;
  products: KnownProduct[];
  baskets: StoreBasket[];
  existing: boolean;
  initialDiscountCents?: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [storeName, setStoreName] = useState(
    initial?.storeName || suggestStoreName(transaction.description)
  );
  const [categoryId, setCategoryId] = useState(transaction.categoryId ?? "");
  const [city, setCity] = useState(initial?.city || "");
  const [purchasedAt, setPurchasedAt] = useState(initial?.purchasedAt || transaction.transactionDate.slice(0, 10));
  const [notes, setNotes] = useState(initial?.notes || "");
  const [receiptText, setReceiptText] = useState("");
  const [discountText, setDiscountText] = useState(
    initialDiscountCents > 0 ? centsToMoneyInput(initialDiscountCents) : ""
  );
  const [parsingReceipt, setParsingReceipt] = useState(false);
  const [items, setItems] = useState<PurchaseFormItem[]>(
    initial?.items.length ? initial.items : [emptyItem(transaction.categoryId ?? "")]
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
    const discountCents = discountText.trim() ? parseMoneyInputToCents(discountText) : 0;
    return {
      rows,
      itemsCents,
      discountCents,
      netCents: settledItemsCents(itemsCents, discountCents),
      difference: statementDifferenceCents(
        transaction.amountCents,
        settledItemsCents(itemsCents, discountCents)
      ),
    };
  }, [items, discountText, transaction.amountCents]);

  function updateItem(key: string, patch: Partial<PurchaseFormItem>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function applyKnownStore() {
    const match = stores.find((store) => store.name.localeCompare(storeName.trim(), "pt-BR", { sensitivity: "accent" }) === 0);
    if (!match?.city || city.trim()) return;
    setCity(match.city);
  }

  const basket = baskets.find(
    (entry) => entry.storeName.localeCompare(storeName.trim(), "pt-BR", { sensitivity: "accent" }) === 0
  );

  function applyProduct(key: string, productId: string) {
    const product = products.find((entry) => entry.id === productId);
    if (!product) return;
    updateItem(key, {
      name: product.name,
      unit: product.defaultUnit,
    });
  }

  function applyParsed(parsed: ParsedReceipt) {
    if (parsed.lines.length === 0) {
      toast.error(parsed.warnings[0] ?? "Não achei itens nessa nota");
      return;
    }
    const hasItems = items.some((item) => item.name.trim());
    if (hasItems && !window.confirm("Substituir os itens atuais pelos da nota?")) return;
    if (parsed.purchasedAt) setPurchasedAt(parsed.purchasedAt);
    if (parsed.storeName) setStoreName(parsed.storeName);
    if (parsed.city) setCity(parsed.city);
    if (parsed.note) setNotes((current) => (current.trim() ? current : parsed.note ?? ""));
    setDiscountText(parsed.discountCents ? centsToMoneyInput(parsed.discountCents) : "");
    setItems(
      parsed.lines.map((line) => ({
        key: crypto.randomUUID(),
        name: line.productName,
        brand: line.brand,
        categorySlug: categoryId,
        quantity: formatQuantityInput(line.quantity),
        unit: line.unit,
        unitPrice: centsToMoneyInput(line.unitPriceCents),
        receiptNote: line.note,
        receiptStatus: line.status,
      }))
    );
    const review = parsed.lines.filter((line) => line.status === "revisar").length;
    const warning = parsed.warnings[0];
    toast.success(
      review > 0
        ? `${parsed.lines.length} itens. ${review} para revisar.`
        : `${parsed.lines.length} itens lidos.`
    );
    if (warning) toast.warning(warning);
  }

  function readReceipt() {
    applyParsed(
      parseReceiptMarkdown(
        receiptText,
        products.map((product) => ({ name: product.name, brands: product.brands }))
      )
    );
  }

  function readReceiptFile(file: File) {
    const pdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!pdf) {
      void file.text().then(setReceiptText);
      return;
    }
    setParsingReceipt(true);
    const form = new FormData();
    form.set("file", file);
    void parseReceiptPdf(form)
      .then((result) => {
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        applyParsed(result.receipt);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Não consegui ler o PDF");
      })
      .finally(() => setParsingReceipt(false));
  }

  function copyBasket() {
    if (!basket) return;
    setItems(
      basket.items.map((item) => ({
        ...item,
        key: crypto.randomUUID(),
      }))
    );
    toast.success("Itens da última compra nesta loja. Confira os preços.");
  }

  function changeCategory(next: string) {
    setItems((rows) =>
      rows.map((item) =>
        item.categorySlug === categoryId || item.categorySlug === ""
          ? { ...item, categorySlug: next }
          : item
      )
    );
    setCategoryId(next);
  }

  function handleSave() {
    startTransition(async () => {
      try {
        const draft = items
          .map((item) => ({
            name: item.name,
            brand: item.brand,
            categorySlug: item.categorySlug,
            quantity: parseDecimal(item.quantity) ?? 0,
            unit: item.unit,
            unitPriceCents: parseMoneyInputToCents(item.unitPrice),
          }))
          .filter((item) => item.name.trim());

        await savePurchaseDetail({
          transactionId: transaction.id,
          storeName,
          categoryId: categoryId || undefined,
          city,
          purchasedAt,
          notes,
          discountCents: totals.discountCents,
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
            <Label htmlFor="purchase-category">Tipo</Label>
            <select
              id="purchase-category"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={categoryId}
              onChange={(event) => changeCategory(event.target.value)}
            >
              <option value="">Sem categoria</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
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
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Itens</CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {basket ? (
              <Button type="button" variant="outline" size="sm" onClick={copyBasket}>
                Copiar última compra
              </Button>
            ) : null}
            <span>Soma {formatCurrency(totals.netCents)}</span>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              Desconto
              <Input
                className="h-8 w-24"
                inputMode="decimal"
                placeholder="0,00"
                value={discountText}
                onChange={(event) => setDiscountText(event.target.value)}
              />
            </label>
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
          <div className="space-y-2 rounded-lg border border-dashed p-3">
            <Label htmlFor="receipt-md">Nota fiscal</Label>
            <textarea
              id="receipt-md"
              className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={receiptText}
              onChange={(event) => setReceiptText(event.target.value)}
              placeholder="Cole o markdown da NFC-e ou envie o PDF da consulta na SEFAZ."
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={readReceipt} disabled={!receiptText.trim() || parsingReceipt}>
                Ler nota
              </Button>
              <label className="text-sm text-muted-foreground">
                <input
                  type="file"
                  accept=".pdf,.md,.txt,application/pdf,text/markdown,text/plain"
                  className="mr-2 text-sm"
                  disabled={parsingReceipt}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    readReceiptFile(file);
                  }}
                />
                {parsingReceipt ? "lendo o PDF…" : "ou escolha o PDF ou o markdown"}
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              O PDF da consulta da NFC-e preenche loja, data, itens e desconto. O que vier cortado fica marcado para você corrigir.
            </p>
          </div>
          {items.map((item, index) => (
            <div key={item.key} className="rounded-lg border p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex flex-wrap items-center gap-2">
                  Item {index + 1}
                  {item.receiptStatus === "entendeu" ? <Badge variant="success">entendeu</Badge> : null}
                  {item.receiptStatus === "revisar" ? <Badge variant="warning">revisar</Badge> : null}
                  {item.receiptNote ? <span>{item.receiptNote}</span> : null}
                </span>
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
                {products.length > 0 ? (
                  <select
                    aria-label="Produto já cadastrado"
                    className="flex h-10 rounded-md border border-input bg-background px-3 text-sm md:col-span-12"
                    value=""
                    onChange={(event) => applyProduct(item.key, event.target.value)}
                  >
                  <option value="">Produto já cadastrado</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                      {product.brands.length > 0 ? ` · ${product.brands.join(", ")}` : ""} · {product.defaultUnit}
                    </option>
                  ))}
                  </select>
                ) : null}
                <Input
                  className="md:col-span-3"
                  placeholder="Produto"
                  value={item.name}
                  onChange={(event) => updateItem(item.key, { name: event.target.value })}
                />
                <div className="md:col-span-2">
                  <Input
                    list={`brands-${item.key}`}
                    placeholder="Marca, ou vazio"
                    value={item.brand}
                    onChange={(event) => updateItem(item.key, { brand: event.target.value })}
                  />
                  <datalist id={`brands-${item.key}`}>
                    {(
                      products.find(
                        (product) =>
                          product.name.localeCompare(item.name.trim(), "pt-BR", { sensitivity: "accent" }) === 0
                      )?.brands ?? []
                    ).map((brand) => (
                      <option key={brand} value={brand} />
                    ))}
                  </datalist>
                </div>
                <select
                  aria-label="Categoria do produto"
                  className="flex h-10 rounded-md border border-input bg-background px-3 text-sm md:col-span-2"
                  value={item.categorySlug}
                  onChange={(event) => updateItem(item.key, { categorySlug: event.target.value })}
                >
                  {categories.some((category) => category.id === item.categorySlug) ? null : (
                    <option value={item.categorySlug}>{item.categorySlug || "Sem categoria"}</option>
                  )}
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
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
                <div className="flex h-10 items-center text-sm font-medium md:col-span-1 md:justify-end">
                  {totals.rows[index] == null ? "—" : formatCurrency(totals.rows[index]!)}
                </div>
              </div>
            </div>
          ))}
          <Button type="button" variant="outline" onClick={() => setItems((current) => [...current, emptyItem(categoryId)])}>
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
