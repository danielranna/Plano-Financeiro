"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  assignTransactionToFixedCost,
  clearTransactionFixedCost,
  listFixedChoices,
} from "@/lib/actions/fixed-costs";
import { getDetailWizardData, savePurchaseDetail } from "@/lib/actions/purchases";
import { compareFixedCost, type FixedCostChoice } from "@/lib/fixed-costs/compare";
import { ITEM_UNITS, suggestStoreName } from "@/lib/purchases/catalog";
import { compareKey, lineTotalCents, settledItemsCents, statementDifferenceCents } from "@/lib/purchases/prices";
import {
  defaultVariableLines,
  establishmentKey,
  filterProductsByQuery,
  productsForStore,
  type DetailWizardData,
  type WizardLineDraft,
  type WizardStoreProduct,
} from "@/lib/purchases/store-products";
import { getTransactionReferenceMonth } from "@/lib/transactions/summary";
import type { Transaction } from "@/types/database";
import { centsToMoneyInput, formatCurrency, parseMoneyInputToCents } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type WizardLine = WizardLineDraft & { key: string; catalogKey?: string };
type DetailMode = "variable" | "fixed";

function parseDecimal(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes(",") ? trimmed.replace(/\./g, "").replace(",", ".") : trimmed;
  const amount = Number.parseFloat(normalized);
  return Number.isFinite(amount) ? amount : null;
}

function differenceLabel(cents: number) {
  if (cents === 0) return "no estimado";
  if (cents > 0) return `acima ${formatCurrency(cents)}`;
  return `abaixo ${formatCurrency(Math.abs(cents))}`;
}

function fillSingleEmptyPrice(lines: WizardLine[], amountCents: number): WizardLine[] {
  if (lines.length !== 1 || lines[0].unitPrice.trim()) return lines;
  return [{ ...lines[0], unitPrice: centsToMoneyInput(amountCents) }];
}

function toLines(drafts: WizardLineDraft[], products: WizardStoreProduct[]): WizardLine[] {
  return drafts.map((draft) => ({
    ...draft,
    key: crypto.randomUUID(),
    catalogKey: products.find((product) => compareKey(product.name) === compareKey(draft.name))?.key,
  }));
}

function blankLine(categorySlug: string): WizardLine {
  return {
    key: crypto.randomUUID(),
    name: "",
    brand: "",
    categorySlug: categorySlug || "outros",
    quantity: "1",
    unit: "un",
    unitPrice: "",
  };
}

export function DetailWizardDialog({
  transaction,
  monthTransactions,
  open,
  onOpenChange,
}: {
  transaction: Transaction | null;
  monthTransactions: Transaction[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<DetailMode>(transaction?.fixed_entry_id ? "fixed" : "variable");
  const [linkedFixed, setLinkedFixed] = useState(Boolean(transaction?.fixed_entry_id));
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<DetailWizardData | null>(null);
  const [choices, setChoices] = useState<FixedCostChoice[]>([]);
  const [loadingChoices, setLoadingChoices] = useState(false);
  const [entryId, setEntryId] = useState(transaction?.fixed_entry_id ?? "");
  const [storeName, setStoreName] = useState("");
  const [appliedStore, setAppliedStore] = useState("");
  const [city, setCity] = useState("");
  const [purchasedAt, setPurchasedAt] = useState("");
  const [notes, setNotes] = useState("");
  const [discountText, setDiscountText] = useState("");
  const [items, setItems] = useState<WizardLine[]>([]);
  const [pristine, setPristine] = useState(true);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const amountCents = transaction?.amount_cents ?? 0;
  const categoryId = transaction?.category_id ?? "";
  const storeProducts = data ? productsForStore(data.stores, appliedStore || storeName) : [];

  useEffect(() => {
    if (!open || !transaction) return;
    let cancelled = false;
    setLoading(true);
    setLoadingChoices(true);
    const referenceMonth = getTransactionReferenceMonth(transaction);

    void getDetailWizardData(transaction.id)
      .then((wizard) => {
        if (cancelled) return;
        if (!wizard) {
          toast.error("Não encontrei este lançamento");
          return;
        }
        const products = productsForStore(wizard.stores, wizard.storeName);
        const drafts = wizard.hasExisting
          ? wizard.items
          : defaultVariableLines(products, transaction.amount_cents, transaction.category_id ?? "");
        setData(wizard);
        setStoreName(wizard.storeName);
        setAppliedStore(wizard.storeName);
        setCity(wizard.city);
        setPurchasedAt(wizard.purchasedAt);
        setNotes(wizard.notes);
        setDiscountText(wizard.discountCents > 0 ? centsToMoneyInput(wizard.discountCents) : "");
        setItems(toLines(drafts, products));
        setPristine(!wizard.hasExisting);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        toast.error(error instanceof Error ? error.message : "Não consegui abrir o detalhe");
        const fallback = suggestFallback(transaction);
        setData(fallback);
        setStoreName(fallback.storeName);
        setAppliedStore(fallback.storeName);
        setPurchasedAt(fallback.purchasedAt);
        setItems(toLines(fallback.items, []));
        setPristine(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    void listFixedChoices(referenceMonth)
      .then((rows) => {
        if (!cancelled) setChoices(rows);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : "Não consegui carregar os custos fixos");
          setChoices([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingChoices(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, transaction]);

  const totals = useMemo(() => {
    const rows = items.map((item) => {
      const quantity = parseDecimal(item.quantity);
      const unitPriceCents = item.unitPrice.trim() ? parseMoneyInputToCents(item.unitPrice) : null;
      return quantity != null && quantity > 0 && unitPriceCents != null
        ? lineTotalCents(quantity, unitPriceCents)
        : null;
    });
    const itemsCents = rows.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    const discountCents = discountText.trim() ? parseMoneyInputToCents(discountText) : 0;
    const netCents = settledItemsCents(itemsCents, discountCents);
    return {
      rows,
      netCents,
      discountCents,
      difference: statementDifferenceCents(amountCents, netCents),
    };
  }, [items, discountText, amountCents]);

  if (!transaction) return null;

  const referenceMonth = getTransactionReferenceMonth(transaction);
  const [year, month] = referenceMonth.split("-").map(Number);
  const selectedFixed = choices.find((choice) => choice.id === entryId) ?? null;
  const othersCents = monthTransactions
    .filter((row) => row.fixed_entry_id === entryId && row.id !== transaction.id)
    .reduce((sum, row) => sum + row.amount_cents, 0);
  const comparison = selectedFixed
    ? compareFixedCost(selectedFixed.estimatedCents, othersCents + transaction.amount_cents)
    : null;

  function updateItem(key: string, patch: Partial<WizardLine>) {
    setPristine(false);
    setItems((current) =>
      current.map((item) => {
        if (item.key !== key) return item;
        const next = { ...item, ...patch };
        if (patch.catalogKey === undefined && patch.name != null && item.catalogKey) {
          const known = [...storeProducts, ...(data?.categoryProducts ?? [])].find(
            (entry) => entry.key === item.catalogKey
          );
          if (known && compareKey(known.name) !== compareKey(next.name)) next.catalogKey = undefined;
        }
        return next;
      })
    );
  }

  function toggleProduct(product: WizardStoreProduct, checked: boolean) {
    setPristine(false);
    setItems((current) => {
      const exists = current.some(
        (item) => item.catalogKey === product.key || compareKey(item.name) === compareKey(product.name)
      );
      const next = checked
        ? exists
          ? current
          : [
              ...current,
              {
                key: crypto.randomUUID(),
                catalogKey: product.key,
                name: product.name,
                brand: product.brand,
                categorySlug: product.categorySlug || categoryId || "outros",
                quantity: "1",
                unit: product.unit || "un",
                unitPrice: "",
              },
            ]
        : current.filter(
            (item) => item.catalogKey !== product.key && compareKey(item.name) !== compareKey(product.name)
          );
      return fillSingleEmptyPrice(next, amountCents);
    });
  }

  function addProduct() {
    setPristine(false);
    setItems((current) => fillSingleEmptyPrice([...current, blankLine(categoryId)], amountCents));
  }

  function applyStore() {
    if (!data) return;
    setAppliedStore(storeName);
    const known = data.stores.find((store) => establishmentKey(store.name) === establishmentKey(storeName));
    if (known?.city && !city.trim()) setCity(known.city);
    if (!pristine || data.hasExisting) return;
    const products = productsForStore(data.stores, storeName);
    const next = toLines(defaultVariableLines(products, amountCents, categoryId), products);
    itemsRef.current = next;
    setItems(next);
  }

  function saveVariable() {
    const draft = itemsRef.current
      .map((item) => ({
        name: item.name,
        brand: item.brand,
        categorySlug: item.categorySlug || categoryId || "outros",
        quantity: parseDecimal(item.quantity) ?? 0,
        unit: item.unit,
        unitPriceCents: parseMoneyInputToCents(item.unitPrice),
        priced: Boolean(item.unitPrice.trim()),
      }))
      .filter((item) => item.name.trim());

    if (!storeName.trim()) {
      toast.error("Informe a loja");
      return;
    }
    if (draft.length === 0) {
      toast.error("Informe o produto");
      return;
    }
    if (draft.some((item) => !item.priced)) {
      toast.error("Informe o preço de cada produto");
      return;
    }
    if (draft.some((item) => item.quantity <= 0)) {
      toast.error("Informe a quantidade");
      return;
    }

    startTransition(async () => {
      try {
        await savePurchaseDetail({
          transactionId: transaction!.id,
          storeName,
          categoryId: categoryId || undefined,
          city,
          purchasedAt,
          notes,
          discountCents: totals.discountCents,
          items: draft.map((item) => ({
            name: item.name,
            brand: item.brand,
            categorySlug: item.categorySlug,
            quantity: item.quantity,
            unit: item.unit,
            unitPriceCents: item.unitPriceCents,
          })),
        });
        if (linkedFixed) await clearTransactionFixedCost(transaction!.id);
        toast.success("Compra detalhada");
        onOpenChange(false);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao salvar");
      }
    });
  }

  function saveFixed() {
    if (!entryId) {
      toast.error("Escolha o custo fixo");
      return;
    }
    startTransition(async () => {
      try {
        await assignTransactionToFixedCost({ transactionId: transaction!.id, fixedEntryId: entryId });
        setLinkedFixed(true);
        toast.success("Lançamento ligado ao custo fixo");
        onOpenChange(false);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao salvar");
      }
    });
  }

  function clearFixed() {
    startTransition(async () => {
      try {
        await clearTransactionFixedCost(transaction!.id);
        setLinkedFixed(false);
        setEntryId("");
        setMode("variable");
        toast.success("Lançamento voltou para variável");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao desfazer");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Detalhar lançamento</DialogTitle>
          <DialogDescription>
            {transaction.description} · {formatCurrency(transaction.amount_cents)}. O padrão é custo variável. O
            fixo fica para poucas despesas do planejamento.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={mode === "variable" ? "default" : "outline"} onClick={() => setMode("variable")}>
            Custo variável
          </Button>
          <Button type="button" variant={mode === "fixed" ? "default" : "outline"} onClick={() => setMode("fixed")}>
            Custo fixo
          </Button>
        </div>

        {mode === "fixed" ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Custo fixo do planejamento</Label>
              <Select value={entryId || undefined} onValueChange={setEntryId} disabled={loadingChoices}>
                <SelectTrigger>
                  <SelectValue placeholder={loadingChoices ? "Carregando…" : "Escolha"} />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((choice) => (
                    <SelectItem key={choice.id} value={choice.id}>
                      {choice.label} · estimado {formatCurrency(choice.estimatedCents)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {choices.length === 0 && !loadingChoices ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma despesa fixa neste mês.{" "}
                  <Link href={`/planejamento?year=${year}&month=${month}`} className="underline">
                    Cadastre em Planejamento
                  </Link>
                  .
                </p>
              ) : null}
            </div>

            {comparison && selectedFixed ? (
              <div className="grid gap-3 rounded-lg border p-3 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-muted-foreground">Estimado</p>
                  <p className="font-medium">{formatCurrency(comparison.estimatedCents)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Gasto no mês</p>
                  <p className="font-medium">{formatCurrency(comparison.actualCents)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Diferença</p>
                  <Badge variant={comparison.differenceCents === 0 ? "success" : "warning"}>
                    {differenceLabel(comparison.differenceCents)}
                  </Badge>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              {linkedFixed ? (
                <Button type="button" variant="outline" onClick={clearFixed} disabled={pending}>
                  Tratar como variável
                </Button>
              ) : null}
              <Button type="button" onClick={saveFixed} disabled={pending || !entryId}>
                Salvar custo fixo
              </Button>
            </div>
          </div>
        ) : (
          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
            {loading ? <p className="text-sm text-muted-foreground">Carregando produtos deste estabelecimento…</p> : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="wizard-store">Loja</Label>
                <Input
                  id="wizard-store"
                  list="wizard-stores"
                  value={storeName}
                  onChange={(event) => setStoreName(event.target.value)}
                  onBlur={applyStore}
                  placeholder="Nome da loja"
                />
                <datalist id="wizard-stores">
                  {(data?.stores ?? []).map((store) => (
                    <option key={store.name} value={store.name} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-2">
                <Label htmlFor="wizard-date">Data da compra</Label>
                <Input
                  id="wizard-date"
                  type="date"
                  value={purchasedAt}
                  onChange={(event) => setPurchasedAt(event.target.value)}
                />
              </div>
            </div>

            {!loading && !data?.hasExisting && storeProducts.length === 1 ? (
              <p className="text-sm text-muted-foreground">
                Um produto só neste estabelecimento. Ele já entra com o valor do lançamento.
              </p>
            ) : null}
            {!loading && !data?.hasExisting && storeProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {data?.categoryName
                  ? `Nenhum produto nesta loja. A lista é dos produtos de ${data.categoryName}, inclusive de outras lojas. Se não achar, adicione um novo.`
                  : "Nenhum produto neste estabelecimento ainda. Informe o desta compra."}
              </p>
            ) : null}
            {!loading && storeProducts.length > 1 ? (
              <div className="space-y-2">
                <Label>Produtos deste estabelecimento</Label>
                <div className="max-h-40 space-y-2 overflow-y-auto rounded-lg border p-3">
                  {storeProducts.map((product) => {
                    const checked = items.some(
                      (item) =>
                        item.catalogKey === product.key || compareKey(item.name) === compareKey(product.name)
                    );
                    return (
                      <label key={product.key} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) => toggleProduct(product, Boolean(value))}
                        />
                        <span>
                          {product.name}
                          {product.brand ? ` · ${product.brand}` : ""}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">
                  Marque os produtos desta compra. Se marcar só um, o preço fica o valor do lançamento.
                </p>
              </div>
            ) : null}

            {items.map((item, index) => (
              <div key={item.key} className="rounded-lg border p-3">
                <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                  <span>Produto {index + 1}</span>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-destructive"
                    onClick={() => {
                      setPristine(false);
                      setItems((current) =>
                        fillSingleEmptyPrice(
                          current.filter((row) => row.key !== item.key),
                          amountCents
                        )
                      );
                    }}
                  >
                    <Trash2 className="size-3.5" />
                    Tirar
                  </button>
                </div>
                <div className="grid gap-2 md:grid-cols-12">
                  <ProductSuggest
                    name={item.name}
                    categoryName={data?.categoryName ?? transaction.category?.name ?? null}
                    products={data?.categoryProducts ?? []}
                    onNameChange={(name) => updateItem(item.key, { name })}
                    onPick={(product) =>
                      updateItem(item.key, {
                        name: product.name,
                        brand: product.brand || item.brand,
                        unit: product.unit || item.unit,
                        categorySlug: item.categorySlug || product.categorySlug,
                        catalogKey: product.key,
                      })
                    }
                  />
                  <Input
                    className="md:col-span-3"
                    placeholder="Marca, ou vazio"
                    value={item.brand}
                    onChange={(event) => updateItem(item.key, { brand: event.target.value })}
                  />
                  <Input
                    className="md:col-span-1"
                    inputMode="decimal"
                    placeholder="Qtd"
                    value={item.quantity}
                    onChange={(event) => updateItem(item.key, { quantity: event.target.value })}
                  />
                  <select
                    aria-label="Unidade"
                    className="flex h-10 rounded-md border border-input bg-background px-3 text-sm md:col-span-2"
                    value={item.unit}
                    onChange={(event) => updateItem(item.key, { unit: event.target.value })}
                  >
                    {(ITEM_UNITS as readonly string[]).includes(item.unit) ? null : (
                      <option value={item.unit}>{item.unit}</option>
                    )}
                    {ITEM_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                  <Input
                    className="md:col-span-2"
                    inputMode="decimal"
                    placeholder="Preço"
                    value={item.unitPrice}
                    onChange={(event) => updateItem(item.key, { unitPrice: event.target.value })}
                  />
                </div>
                <p className="mt-2 text-right text-sm font-medium">
                  {totals.rows[index] == null ? "—" : formatCurrency(totals.rows[index]!)}
                </p>
              </div>
            ))}

            <Button type="button" variant="outline" onClick={addProduct}>
              <Plus />
              Adicionar produto novo
            </Button>

            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>Soma {formatCurrency(totals.netCents)}</span>
              {discountText ? (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Desconto
                  <Input
                    className="h-8 w-24"
                    inputMode="decimal"
                    value={discountText}
                    onChange={(event) => setDiscountText(event.target.value)}
                  />
                </label>
              ) : null}
              {items.length > 0 ? (
                totals.difference === 0 ? (
                  <Badge variant="success">fecha com o extrato</Badge>
                ) : (
                  <Badge variant="warning">
                    {totals.difference > 0 ? "sobra" : "falta"} {formatCurrency(Math.abs(totals.difference))}
                  </Badge>
                )
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="link" className="h-auto px-0" asChild>
                <Link href={`/compras/${transaction.id}`}>Precisa da nota fiscal? Abrir a ficha</Link>
              </Button>
              <Button type="button" onClick={saveVariable} disabled={pending || loading}>
                Salvar detalhe
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function suggestFallback(transaction: Transaction): DetailWizardData {
  const storeName = suggestStoreName(transaction.description);
  return {
    storeName,
    city: "",
    purchasedAt: transaction.transaction_date.slice(0, 10),
    notes: "",
    discountCents: 0,
    hasExisting: false,
    categoryName: transaction.category?.name ?? null,
    categoryProducts: [],
    items: defaultVariableLines([], transaction.amount_cents, transaction.category_id ?? ""),
    stores: [],
  };
}

function ProductSuggest({
  name,
  categoryName,
  products,
  onNameChange,
  onPick,
}: {
  name: string;
  categoryName: string | null;
  products: WizardStoreProduct[];
  onNameChange: (name: string) => void;
  onPick: (product: WizardStoreProduct) => void;
}) {
  const [open, setOpen] = useState(false);
  const matches = filterProductsByQuery(products, name);
  const exact = products.some((product) => compareKey(product.name) === compareKey(name));
  const showAdd = name.trim().length > 0 && !exact;
  const showList = open && (matches.length > 0 || showAdd || products.length === 0);

  function choose(product: WizardStoreProduct) {
    onPick(product);
    setOpen(false);
  }

  return (
    <div className="md:col-span-4">
      <Input
        placeholder={categoryName ? `Produto de ${categoryName}` : "Produto"}
        value={name}
        aria-expanded={showList}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onChange={(event) => {
          onNameChange(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (matches[0]) choose(matches[0]);
          else setOpen(false);
        }}
      />
      {showList ? (
        <div className="mt-1 max-h-40 overflow-y-auto rounded-md border bg-popover">
          {matches.length > 0 ? (
            <ul>
              {matches.map((product) => (
                <li key={product.key}>
                  <button
                    type="button"
                    className="flex w-full px-3 py-2 text-left text-sm hover:bg-accent"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(product)}
                  >
                    {product.name}
                    {product.brand ? ` · ${product.brand}` : ""}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              {categoryName ? `Nenhum produto em ${categoryName} ainda.` : "Nenhum produto cadastrado ainda."}
            </p>
          )}
          {showAdd ? (
            <button
              type="button"
              className="flex w-full border-t px-3 py-2 text-left text-sm font-medium hover:bg-accent"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setOpen(false)}
            >
              Adicionar {name.trim()}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
