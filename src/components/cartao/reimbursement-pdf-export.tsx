"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { Person, Transaction } from "@/types/database";
import {
  computeOwedByCategory,
  computeSelfByCategory,
  computeTransactionSummary,
  formatReferenceMonthLabel,
  formatReferenceMonthShort,
  getPersonOwedTransactions,
  getPreviousReferenceMonth,
  getSelfTransactions,
  resolveMonthComparison,
} from "@/lib/transactions/summary";
import { listPurchases } from "@/lib/actions/purchases";
import {
  generateSpendingReportPdf,
  type ReportPurchaseDetail,
} from "@/lib/reports/reimbursement-pdf";
import {
  MonthCategoryComparisonSection,
  type ComparisonScopeValue,
} from "@/components/charts/month-category-comparison";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FileDown } from "lucide-react";

const SELF_OPTION_ID = "__self__";

function formatMonthLabel(monthFilter: string): string {
  if (monthFilter === "all") return "Todas as faturas";
  return formatReferenceMonthLabel(monthFilter);
}

export function ReimbursementPdfExport({
  transactions,
  allTransactions,
  people,
  monthFilter,
}: {
  transactions: Transaction[];
  allTransactions: Transaction[];
  people: Person[];
  monthFilter: string;
}) {
  const summary = useMemo(
    () => computeTransactionSummary(transactions, people),
    [transactions, people]
  );

  const peopleWithDebt = useMemo(
    () =>
      summary.byPerson
        .map((item) => people.find((p) => p.id === item.personId))
        .filter((p): p is Person => Boolean(p)),
    [summary.byPerson, people]
  );

  const hasSelfSpending = summary.selfTotal > 0;

  const defaultSelection = hasSelfSpending
    ? SELF_OPTION_ID
    : peopleWithDebt[0]?.id ?? "";

  const [selectedId, setSelectedId] = useState(defaultSelection);

  const selectedPerson =
    selectedId !== SELF_OPTION_ID
      ? people.find((p) => p.id === selectedId)
      : null;

  const monthPair = useMemo(() => {
    if (monthFilter === "all") return null;
    const previousMonth = getPreviousReferenceMonth(allTransactions, monthFilter);
    if (!previousMonth) return null;
    return { currentMonth: monthFilter, previousMonth };
  }, [allTransactions, monthFilter]);

  const fixedScope: ComparisonScopeValue | undefined = selectedId
    ? selectedId === SELF_OPTION_ID
      ? "self"
      : `person:${selectedId}`
    : undefined;

  function buildMonthComparisonPdf() {
    if (!monthPair || !fixedScope) return undefined;

    const comparison =
      fixedScope === "self"
        ? resolveMonthComparison(allTransactions, monthPair.currentMonth, {
            type: "self",
          })
        : resolveMonthComparison(allTransactions, monthPair.currentMonth, {
            type: "person",
            personId: fixedScope.replace("person:", ""),
          });

    if (!comparison) return undefined;

    return {
      previousMonthLabel: formatReferenceMonthShort(comparison.previousMonth),
      currentMonthLabel: formatReferenceMonthShort(comparison.currentMonth),
      items: comparison.items,
    };
  }

  async function purchaseDetailsFor(transactionIds: string[]): Promise<Map<string, ReportPurchaseDetail>> {
    const purchases = await listPurchases();
    const wanted = new Set(transactionIds);
    const details = new Map<string, ReportPurchaseDetail>();
    for (const purchase of purchases) {
      if (!wanted.has(purchase.transaction_id) || !(purchase.items ?? []).length) continue;
      details.set(purchase.transaction_id, {
        storeName: purchase.store?.name ?? "Loja",
        items: (purchase.items ?? []).map((item) => ({
          name: item.name,
          brand: item.brand,
          quantity: item.quantity,
          unit: item.unit,
          unitPriceCents: item.unit_price_cents,
          totalPriceCents: item.total_price_cents,
        })),
      });
    }
    return details;
  }

  async function handleExport(detailed = false) {
    const monthLabel = formatMonthLabel(monthFilter);
    const monthComparisonPdf = buildMonthComparisonPdf();

    if (selectedId === SELF_OPTION_ID) {
      const selfTransactions = getSelfTransactions(transactions);

      if (selfTransactions.length === 0) {
        toast.error("Nenhum gasto seu neste filtro");
        return;
      }

      try {
        const lineItems = selfTransactions.map((item) => ({
          transaction: item.transaction,
          amountCents: item.selfCents,
        }));
        const purchaseDetails = detailed
          ? await purchaseDetailsFor(lineItems.map((item) => item.transaction.id))
          : undefined;
        generateSpendingReportPdf({
          recipientName: "Eu",
          reportTitle: detailed ? "Relatório detalhado de gastos" : "Relatório de Gastos",
          totalLabel: "Total gasto (só eu)",
          amountColumnLabel: "Meu gasto",
          monthLabel,
          lineItems,
          categoryBreakdown: computeSelfByCategory(selfTransactions),
          filePrefix: detailed ? "gastos-detalhado" : "gastos-eu",
          purchaseDetails,
          monthComparison: monthComparisonPdf,
        });
        toast.success(detailed && purchaseDetails?.size === 0 ? "PDF gerado, sem compras detalhadas neste filtro" : "PDF gerado");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao gerar PDF");
      }
      return;
    }

    if (!selectedPerson) {
      toast.error("Selecione uma pessoa");
      return;
    }

    const owedTransactions = getPersonOwedTransactions(
      transactions,
      selectedPerson.id
    );

    if (owedTransactions.length === 0) {
      toast.error("Nenhuma transação para esta pessoa no filtro atual");
      return;
    }

    try {
      const lineItems = owedTransactions.map((item) => ({
        transaction: item.transaction,
        amountCents: item.owedCents,
      }));
      const purchaseDetails = detailed
        ? await purchaseDetailsFor(lineItems.map((item) => item.transaction.id))
        : undefined;
      generateSpendingReportPdf({
        recipientName: selectedPerson.name,
        reportTitle: detailed ? "Relatório detalhado de gastos" : "Relatório de Gastos",
        totalLabel: "Total a pagar",
        amountColumnLabel: "A pagar",
        monthLabel,
        lineItems,
        categoryBreakdown: computeOwedByCategory(owedTransactions),
        filePrefix: detailed ? "reembolso-detalhado" : "reembolso",
        purchaseDetails,
        monthComparison: monthComparisonPdf,
      });
      toast.success(detailed && purchaseDetails?.size === 0 ? "PDF gerado, sem compras detalhadas neste filtro" : "PDF gerado");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao gerar PDF");
    }
  }

  if (!hasSelfSpending && peopleWithDebt.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Exportar relatório (PDF)</CardTitle>
          <p className="text-sm text-muted-foreground">
            O PDF lista os lançamentos. O relatório detalhado aninha, embaixo de cada compra, a loja e os itens com quantidade e valor.
          </p>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-2">
            <Label>Pessoa</Label>
            <Select
              value={selectedId || defaultSelection}
              onValueChange={setSelectedId}
            >
              <SelectTrigger className="w-[220px]">
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {hasSelfSpending ? (
                  <SelectItem value={SELF_OPTION_ID}>
                    Eu (meus gastos)
                  </SelectItem>
                ) : null}
                {peopleWithDebt.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => void handleExport(false)} variant="outline">
            <FileDown className="mr-2 h-4 w-4" />
            Baixar PDF
          </Button>
          <Button onClick={() => void handleExport(true)} variant="outline">
            <FileDown className="mr-2 h-4 w-4" />
            Baixar relatório detalhado
          </Button>
        </CardContent>
      </Card>

      {monthPair && fixedScope ? (
        <MonthCategoryComparisonSection
          allTransactions={allTransactions}
          people={people}
          currentMonth={monthPair.currentMonth}
          previousMonth={monthPair.previousMonth}
          fixedScope={fixedScope}
          hideFilter
          title={
            selectedId === SELF_OPTION_ID
              ? "Comparação — meus gastos"
              : `Comparação — ${selectedPerson?.name ?? "pessoa"}`
          }
        />
      ) : null}
    </div>
  );
}
