import Link from "next/link";
import { listPurchases } from "@/lib/actions/purchases";
import { formatIsoDate, itemsTotalCents, settledItemsCents, statementDifferenceCents } from "@/lib/purchases/prices";
import { formatCurrency } from "@/lib/utils";
import type { Purchase } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function monthTitle(referenceMonth: string) {
  const [year, month] = referenceMonth.split("-").map(Number);
  const label = new Date(year, (month || 1) - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function purchaseFigures(purchase: Purchase) {
  const itemsCents = itemsTotalCents(
    (purchase.items ?? []).map((item) => ({ totalPriceCents: item.total_price_cents }))
  );
  const netCents = settledItemsCents(itemsCents, purchase.discount_cents ?? 0);
  const statementCents = purchase.transaction?.amount_cents ?? 0;
  return {
    itemsCents,
    netCents,
    discountCents: purchase.discount_cents ?? 0,
    statementCents,
    difference: statementDifferenceCents(statementCents, netCents),
  };
}

export default async function ComprasPage() {
  const purchases = await listPurchases();
  const byMonth = new Map<string, Purchase[]>();
  for (const purchase of purchases) {
    const month = purchase.purchased_at.slice(0, 7);
    const group = byMonth.get(month) ?? [];
    group.push(purchase);
    byMonth.set(month, group);
  }
  const months = [...byMonth.keys()].sort().reverse();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Compras</h1>
          <p className="text-muted-foreground">
            Aqui ficam as compras variáveis, como mercado. Custo fixo, como diarista, fica em Custos fixos.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/precos">Comparar preços</Link>
        </Button>
      </div>

      {purchases.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma compra detalhada ainda. Em Transações, crie um lançamento ou use Detalhar na linha do extrato.
        </p>
      ) : (
        <div className="space-y-8">
          {months.map((month) => {
            const rows = byMonth.get(month) ?? [];
            const monthTotal = rows.reduce((sum, purchase) => sum + purchaseFigures(purchase).statementCents, 0);
            return (
              <section key={month} className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <h2 className="text-lg font-semibold">{monthTitle(month)}</h2>
                  <p className="text-sm text-muted-foreground">
                    Total do mês{" "}
                    <span className="text-base font-semibold text-foreground">{formatCurrency(monthTotal)}</span>
                  </p>
                </div>
                <div className="rounded-xl border bg-card">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Loja</TableHead>
                        <TableHead>Lançamento</TableHead>
                        <TableHead className="text-right">Itens</TableHead>
                        <TableHead className="text-right">Extrato</TableHead>
                        <TableHead>Conferência</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((purchase) => {
                        const { netCents, discountCents, statementCents, difference } = purchaseFigures(purchase);
                        return (
                          <TableRow key={purchase.id}>
                            <TableCell>{formatIsoDate(purchase.purchased_at)}</TableCell>
                            <TableCell>
                              <div className="font-medium">{purchase.store?.name ?? "—"}</div>
                              <div className="text-xs text-muted-foreground">
                                {(Array.isArray(purchase.transaction?.category)
                                  ? purchase.transaction?.category[0]?.name
                                  : purchase.transaction?.category?.name) ?? "Sem categoria"}
                                {purchase.store?.city ? ` · ${purchase.store.city}` : ""}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Link href={`/compras/${purchase.transaction_id}`} className="hover:underline">
                                {purchase.transaction?.description ?? "Transação"}
                              </Link>
                              <div className="text-xs text-muted-foreground">
                                {(purchase.items ?? []).length}{" "}
                                {(purchase.items ?? []).length === 1 ? "item" : "itens"}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              {formatCurrency(netCents)}
                              {discountCents > 0 ? (
                                <div className="text-xs text-muted-foreground">
                                  desconto {formatCurrency(discountCents)}
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right">{formatCurrency(statementCents)}</TableCell>
                            <TableCell>
                              {difference === 0 ? (
                                <Badge variant="success">fechou</Badge>
                              ) : (
                                <Badge variant="warning">
                                  {difference > 0 ? "sobra" : "falta"} {formatCurrency(Math.abs(difference))}
                                </Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
