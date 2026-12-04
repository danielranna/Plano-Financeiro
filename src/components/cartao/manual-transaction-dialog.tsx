"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createManualEntry } from "@/lib/actions/manual-entry";
import { parseReceiptPdf } from "@/lib/actions/receipts";
import type { ParsedReceipt } from "@/lib/purchases/receipt";
import type { Account, Card as CreditCard, Category, Person } from "@/types/database";
import { centsToMoneyInput, formatCurrency, parseMoneyInputToCents } from "@/lib/utils";
import { Button } from "@/components/ui/button";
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

function todayIso() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function ManualTransactionDialog({
  open,
  onOpenChange,
  accounts,
  cards,
  categories,
  people,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: Account[];
  cards: CreditCard[];
  categories: Category[];
  people: Person[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const onlyAccount = accounts.length === 1 ? accounts[0] : null;
  const [accountId, setAccountId] = useState(onlyAccount?.id ?? "");
  const [cardId, setCardId] = useState(() => {
    if (!onlyAccount || onlyAccount.account_type === "checking") return "";
    return cards.find((card) => card.account_id === onlyAccount.id)?.id ?? "";
  });
  const [date, setDate] = useState(todayIso);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [rememberCategory, setRememberCategory] = useState(true);
  const [payerId, setPayerId] = useState("none");
  const [notes, setNotes] = useState("");
  const [receipt, setReceipt] = useState<ParsedReceipt | null>(null);
  const [parsing, setParsing] = useState(false);

  const account = accounts.find((entry) => entry.id === accountId);
  const accountCards = useMemo(
    () => cards.filter((card) => card.account_id === accountId),
    [cards, accountId]
  );
  const isChecking = account?.account_type === "checking";

  function reset() {
    setAccountId(accounts.length === 1 ? accounts[0].id : "");
    setCardId("");
    setDate(todayIso());
    setDescription("");
    setAmount("");
    setCategoryId("");
    setRememberCategory(true);
    setPayerId("none");
    setNotes("");
    setReceipt(null);
  }

  function applyReceipt(parsed: ParsedReceipt) {
    setReceipt(parsed);
    if (parsed.storeName) setDescription(parsed.storeName);
    if (parsed.purchasedAt) setDate(parsed.purchasedAt);
    if (parsed.totalCents != null) setAmount(centsToMoneyInput(parsed.totalCents));
    if (parsed.note) setNotes(parsed.note);
    const review = parsed.lines.filter((line) => line.status === "revisar").length;
    toast.success(
      review > 0
        ? `${parsed.lines.length} itens da nota. ${review} para revisar.`
        : `${parsed.lines.length} itens da nota.`
    );
    if (parsed.warnings[0]) toast.warning(parsed.warnings[0]);
  }

  function readPdf(file: File) {
    setParsing(true);
    const form = new FormData();
    form.set("file", file);
    void parseReceiptPdf(form)
      .then((result) => {
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        applyReceipt(result.receipt);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Não consegui ler o PDF");
      })
      .finally(() => setParsing(false));
  }

  function handleSave() {
    const amountCents = parseMoneyInputToCents(amount);
    if (!isChecking && accountCards.length > 0 && !cardId) {
      toast.error("Escolha o cartão");
      return;
    }
    startTransition(async () => {
      try {
        const result = await createManualEntry({
          accountId,
          cardId: isChecking ? null : cardId || null,
          date,
          description,
          amountCents,
          categoryId: categoryId || null,
          rememberCategory: Boolean(categoryId) && rememberCategory,
          payerPersonId: payerId === "none" ? null : payerId,
          purchase: receipt
            ? {
                storeName: receipt.storeName || description,
                city: receipt.city ?? undefined,
                purchasedAt: receipt.purchasedAt || date,
                notes,
                discountCents: receipt.discountCents ?? 0,
                items: receipt.lines.map((line) => ({
                  name: line.productName,
                  brand: line.brand,
                  categorySlug: "outros",
                  quantity: line.quantity,
                  unit: line.unit,
                  unitPriceCents: line.unitPriceCents,
                })),
              }
            : null,
        });
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        toast.success(receipt ? "Lançamento criado com os itens da nota" : "Lançamento criado");
        onOpenChange(false);
        reset();
        if (receipt) router.push(`/compras/${result.id}`);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao criar lançamento");
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo lançamento</DialogTitle>
          <DialogDescription>
            Use quando o gasto não veio no extrato. A conta é a que pagou. Se outra pessoa vai reembolsar, o valor inteiro fica no nome dela.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Conta que pagou</Label>
            <Select
              value={accountId || undefined}
              onValueChange={(value) => {
                setAccountId(value);
                const next = accounts.find((entry) => entry.id === value);
                const nextCard = cards.find((card) => card.account_id === value);
                setCardId(next?.account_type === "checking" ? "" : nextCard?.id ?? "");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Escolha a conta" />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isChecking ? null : (
            <div className="space-y-2">
              <Label>Cartão</Label>
              <Select value={cardId || undefined} onValueChange={setCardId} disabled={accountCards.length === 0}>
                <SelectTrigger>
                  <SelectValue placeholder={accountCards.length ? "Escolha o cartão" : "Sem cartão"} />
                </SelectTrigger>
                <SelectContent>
                  {accountCards.map((card) => (
                    <SelectItem key={card.id} value={card.id}>
                      {card.name}
                      {card.last_digits ? ` ·${card.last_digits}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="manual-date">Data</Label>
            <Input id="manual-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="manual-amount">Valor</Label>
            <Input
              id="manual-amount"
              inputMode="decimal"
              placeholder="0,00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="manual-description">Descrição</Label>
            <Input
              id="manual-description"
              placeholder="Loja ou estabelecimento"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Categoria</Label>
            <Select value={categoryId || "none"} onValueChange={(value) => setCategoryId(value === "none" ? "" : value)}>
              <SelectTrigger>
                <SelectValue placeholder="Sem categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem categoria</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Quem vai pagar</Label>
            <Select value={payerId} onValueChange={setPayerId}>
              <SelectTrigger>
                <SelectValue placeholder="Eu" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Eu</SelectItem>
                {people.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {people.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Para marcar outra pessoa, cadastre ela em{" "}
            <Link href="/configuracoes" className="underline">
              Configurações
            </Link>
            .
          </p>
        ) : null}

        <div className="space-y-2 rounded-lg border border-dashed p-3">
          <Label htmlFor="manual-receipt">PDF da NFC-e</Label>
          <input
            id="manual-receipt"
            type="file"
            accept=".pdf,application/pdf"
            disabled={parsing || pending}
            className="block text-sm"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) readPdf(file);
            }}
          />
          <p className="text-xs text-muted-foreground">
            {parsing
              ? "Lendo a nota…"
              : "O PDF da consulta na SEFAZ preenche data, loja, valor e os itens."}
          </p>
          {receipt ? (
            <p className="text-sm">
              {receipt.lines.length} itens
              {receipt.discountCents ? ` · desconto ${formatCurrency(receipt.discountCents)}` : ""}
              {receipt.city ? ` · ${receipt.city}` : ""}
            </p>
          ) : null}
          {receipt ? (
            <Input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Observação da compra"
            />
          ) : null}
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={rememberCategory}
            onChange={(event) => setRememberCategory(event.target.checked)}
          />
          Lembrar a categoria para este estabelecimento
        </label>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button type="button" onClick={handleSave} disabled={pending || parsing || !accountId}>
            {pending ? "Salvando…" : "Criar lançamento"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
