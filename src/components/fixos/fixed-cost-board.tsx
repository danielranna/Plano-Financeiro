import Link from "next/link";
import { fixedCostBoards, type FixedCostChoice, type FixedCostTransaction } from "@/lib/fixed-costs/compare";
import { formatCurrency } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function differenceLabel(cents: number) {
  if (cents === 0) return "no estimado";
  if (cents > 0) return `acima ${formatCurrency(cents)}`;
  return `abaixo ${formatCurrency(Math.abs(cents))}`;
}

export function FixedCostBoard({
  choices,
  transactions,
}: {
  choices: FixedCostChoice[];
  transactions: FixedCostTransaction[];
}) {
  const rows = fixedCostBoards(choices, transactions);
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nenhuma despesa fixa neste mês. Cadastre em Planejamento, por exemplo a diarista.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {rows.map((row) => (
        <Card key={row.id}>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle>{row.label}</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Estimado {formatCurrency(row.estimatedCents)} · gasto {formatCurrency(row.actualCents)}
              </p>
            </div>
            <Badge variant={row.differenceCents === 0 ? "success" : "warning"}>
              {differenceLabel(row.differenceCents)}
            </Badge>
          </CardHeader>
          <CardContent>
            {row.transactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum lançamento ligado ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {row.transactions.map((tx) => (
                  <li key={tx.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Link href="/cartao/transacoes" className="hover:underline">
                      {tx.date} · {tx.description}
                    </Link>
                    <span className="font-medium">{formatCurrency(tx.amountCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
