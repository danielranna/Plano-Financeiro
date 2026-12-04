import Link from "next/link";
import { MonthNavigator } from "@/components/planejamento/month-navigator";
import { listFixedChoices } from "@/lib/actions/fixed-costs";
import { getTransactions } from "@/lib/actions/transactions";
import { fixedCostBoards, splitByExpenseKind } from "@/lib/fixed-costs/compare";
import { formatReferenceMonthLabel, getTransactionReferenceMonth, ownSpendCents } from "@/lib/transactions/summary";
import type { Transaction } from "@/types/database";
import { formatCurrency, toReferenceMonth } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function payerLabel(tx: Transaction) {
  const parts = (tx.splits ?? [])
    .filter((split) => split.person?.name)
    .map((split) => `${split.person?.name} ${formatCurrency(split.amount_cents)}`);
  const covered = (tx.splits ?? []).reduce((sum, split) => sum + split.amount_cents, 0);
  const selfCents = tx.amount_cents - covered;
  if (parts.length === 0) return "Eu";
  if (selfCents > 0) parts.push(`Eu ${formatCurrency(selfCents)}`);
  return parts.join(" · ");
}

export default async function MonthReportPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const params = await searchParams;
  const now = new Date();
  const year = params.year ? Number(params.year) : now.getFullYear();
  const month = params.month ? Number(params.month) : now.getMonth() + 1;
  const referenceMonth = toReferenceMonth(year, month);

  const [choices, transactions] = await Promise.all([
    listFixedChoices(referenceMonth),
    getTransactions({ referenceMonth }),
  ]);

  const monthTransactions = transactions.filter((tx) => getTransactionReferenceMonth(tx) === referenceMonth);
  const rows = monthTransactions.map((tx) => ({
    tx,
    fixedEntryId: tx.fixed_entry_id ?? null,
  }));
  const split = splitByExpenseKind(rows);
  const fixedTotal = split.fixed.reduce((sum, row) => sum + ownSpendCents(row.tx), 0);
  const variableTotal = split.variable.reduce((sum, row) => sum + ownSpendCents(row.tx), 0);
  const boards = fixedCostBoards(
    choices,
    monthTransactions.map((tx) => ({
      id: tx.id,
      description: tx.description,
      date: tx.transaction_date,
      amountCents: tx.amount_cents,
      fixedEntryId: tx.fixed_entry_id ?? null,
      shares: (tx.splits ?? [])
        .filter((split) => split.person?.name)
        .map((split) => ({
          name: split.person?.name ?? "",
          amountCents: split.amount_cents,
        })),
    }))
  );
  const estimatedTotal = boards.reduce((sum, row) => sum + row.estimatedCents, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Relatório do mês</h1>
          <p className="text-muted-foreground">
            Sua parte em {formatReferenceMonthLabel(referenceMonth)}, separada em fixos e variáveis. O que foi dividido não entra no total.
          </p>
        </div>
        <MonthNavigator year={year} month={month} basePath="/relatorio" />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Total</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatCurrency(fixedTotal + variableTotal)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Fixos</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{formatCurrency(fixedTotal)}</p>
            <p className="text-xs text-muted-foreground">estimado {formatCurrency(estimatedTotal)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Variáveis</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatCurrency(variableTotal)}</CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-semibold">Gastos fixos</h2>
          <Link href={`/fixos?year=${year}&month=${month}`} className="text-sm underline">
            Comparar estimado e gasto
          </Link>
        </div>
        <ReportTable rows={split.fixed.map((row) => row.tx)} empty="Nenhum lançamento ligado a custo fixo neste mês." />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Gastos variáveis</h2>
        <ReportTable
          rows={split.variable.map((row) => row.tx)}
          empty="Nenhum lançamento variável neste mês."
        />
      </section>
    </div>
  );
}

function ReportTable({ rows, empty }: { rows: Transaction[]; empty: string }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <div className="rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Descrição</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Quem paga</TableHead>
            <TableHead className="text-right">Valor</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((tx) => (
            <TableRow key={tx.id}>
              <TableCell>{tx.transaction_date}</TableCell>
              <TableCell>{tx.description}</TableCell>
              <TableCell>
                {tx.fixed_entry ? (
                  <Badge variant="secondary">{tx.fixed_entry.label}</Badge>
                ) : (
                  <Badge variant="outline">Variável</Badge>
                )}
              </TableCell>
              <TableCell>{payerLabel(tx)}</TableCell>
              <TableCell className="text-right">
                {formatCurrency(ownSpendCents(tx))}
                {ownSpendCents(tx) !== tx.amount_cents ? (
                  <span className="block text-xs text-muted-foreground">de {formatCurrency(tx.amount_cents)}</span>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
