import Link from "next/link";
import { listPurchases } from "@/lib/actions/purchases";
import { formatIsoDate, itemsTotalCents, statementDifferenceCents } from "@/lib/purchases/prices";
import { formatCurrency } from "@/lib/utils";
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

export default async function ComprasPage() {
  const purchases = await listPurchases();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Compras</h1>
          <p className="text-muted-foreground">
            Cada linha do extrato pode ser aberta em itens, loja e preço. O detalhe começa em Transações.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/precos">Comparar preços</Link>
        </Button>
      </div>

      {purchases.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhuma compra detalhada ainda. Em Transações, use Detalhar na linha do extrato.
        </p>
      ) : (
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
              {purchases.map((purchase) => {
                const itemsCents = itemsTotalCents(
                  (purchase.items ?? []).map((item) => ({ totalPriceCents: item.total_price_cents }))
                );
                const statementCents = purchase.transaction?.amount_cents ?? 0;
                const difference = statementDifferenceCents(statementCents, itemsCents);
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
                        {(purchase.items ?? []).length} {(purchase.items ?? []).length === 1 ? "item" : "itens"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(itemsCents)}</TableCell>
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
      )}
    </div>
  );
}
