"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { clearTransactionFixedCost } from "@/lib/actions/fixed-costs";
import { compareFixedCost, type FixedCostChoice } from "@/lib/fixed-costs/compare";
import { formatCurrency } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function FixedTransactionNote({
  transactionId,
  amountCents,
  assignment,
  year,
  month,
}: {
  transactionId: string;
  amountCents: number;
  assignment: FixedCostChoice;
  year: number;
  month: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const comparison = compareFixedCost(assignment.estimatedCents, amountCents);

  function clearFixed() {
    startTransition(async () => {
      try {
        await clearTransactionFixedCost(transactionId);
        toast.success("Agora dá para detalhar como compra");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao desfazer");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Custo fixo · {assignment.label}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Este lançamento está em Custos fixos. O estimado do planejamento é{" "}
          {formatCurrency(assignment.estimatedCents)} e este pagamento é {formatCurrency(amountCents)}.
        </p>
        <Badge variant={comparison.differenceCents === 0 ? "success" : "warning"}>
          {comparison.differenceCents === 0
            ? "este pagamento está no estimado"
            : comparison.differenceCents > 0
              ? `este pagamento está ${formatCurrency(comparison.differenceCents)} acima`
              : `este pagamento está ${formatCurrency(Math.abs(comparison.differenceCents))} abaixo`}
        </Badge>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/fixos?year=${year}&month=${month}`}>Ver o mês nos custos fixos</Link>
          </Button>
          <Button type="button" variant="outline" onClick={clearFixed} disabled={pending}>
            Tratar como compra
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
