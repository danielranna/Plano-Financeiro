"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  assignTransactionToFixedCost,
  clearTransactionFixedCost,
  listFixedChoices,
} from "@/lib/actions/fixed-costs";
import { compareFixedCost, type FixedCostChoice } from "@/lib/fixed-costs/compare";
import { getTransactionReferenceMonth } from "@/lib/transactions/summary";
import type { Transaction } from "@/types/database";
import { formatCurrency } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function differenceLabel(cents: number) {
  if (cents === 0) return "no estimado";
  if (cents > 0) return `acima ${formatCurrency(cents)}`;
  return `abaixo ${formatCurrency(Math.abs(cents))}`;
}

export function DetailKindDialog({
  transaction,
  monthTransactions,
  hasPurchaseDetail,
  open,
  onOpenChange,
}: {
  transaction: Transaction | null;
  monthTransactions: Transaction[];
  hasPurchaseDetail: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [choices, setChoices] = useState<FixedCostChoice[]>([]);
  const [loadingChoices, setLoadingChoices] = useState(false);
  const [entryId, setEntryId] = useState("");
  const [showFixed, setShowFixed] = useState(false);

  const referenceMonth = transaction ? getTransactionReferenceMonth(transaction) : "";

  useEffect(() => {
    if (!open || !transaction) return;
    setEntryId(transaction.fixed_entry_id ?? "");
    setShowFixed(Boolean(transaction.fixed_entry_id));
    setLoadingChoices(true);
    void listFixedChoices(referenceMonth)
      .then(setChoices)
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "Não consegui carregar os custos fixos");
        setChoices([]);
      })
      .finally(() => setLoadingChoices(false));
  }, [open, transaction, referenceMonth]);

  if (!transaction) return null;

  const selected = choices.find((choice) => choice.id === entryId) ?? null;
  const linked = monthTransactions.filter((row) => row.fixed_entry_id === entryId);
  const othersCents = linked
    .filter((row) => row.id !== transaction.id)
    .reduce((sum, row) => sum + row.amount_cents, 0);
  const comparison = selected
    ? compareFixedCost(selected.estimatedCents, othersCents + transaction.amount_cents)
    : null;
  const [year, month] = referenceMonth.split("-").map(Number);

  function saveFixed() {
    if (!entryId) {
      toast.error("Escolha o custo fixo");
      return;
    }
    startTransition(async () => {
      try {
        await assignTransactionToFixedCost({ transactionId: transaction!.id, fixedEntryId: entryId });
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
        toast.success("Lançamento voltou para variável");
        setShowFixed(false);
        setEntryId("");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao desfazer");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Detalhar lançamento</DialogTitle>
          <DialogDescription>
            {transaction.description} · {formatCurrency(transaction.amount_cents)}. Compra de mercado vai para
            Compras. Custo fixo, como a diarista, vai para Custos fixos.
          </DialogDescription>
        </DialogHeader>

        {showFixed ? (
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

            {comparison && selected ? (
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
              <Button type="button" variant="outline" onClick={() => setShowFixed(false)} disabled={pending}>
                Voltar
              </Button>
              {transaction.fixed_entry_id ? (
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
          <div className="grid gap-3">
            <Button type="button" variant="outline" className="h-auto justify-start px-4 py-3 text-left" asChild>
              <Link href={`/compras/${transaction.id}`}>
                <span>
                  <span className="block font-medium">Compra variável</span>
                  <span className="block text-sm font-normal text-muted-foreground">
                    {hasPurchaseDetail ? "Ver os itens já lançados." : "Mercado, farmácia e o que tem nota de itens."}
                  </span>
                </span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-auto justify-start px-4 py-3 text-left"
              onClick={() => setShowFixed(true)}
            >
              <span>
                <span className="block font-medium">Custo fixo</span>
                <span className="block text-sm font-normal text-muted-foreground">
                  Liga a uma despesa do planejamento e compara com o estimado. Não entra em Compras.
                </span>
              </span>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
