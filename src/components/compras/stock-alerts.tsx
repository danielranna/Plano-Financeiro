import Link from "next/link";
import { formatIsoDate } from "@/lib/purchases/prices";
import type { UsageForecast } from "@/lib/purchases/usage";

function remainingLabel(forecast: UsageForecast) {
  if (forecast.daysRemaining == null) return "falta outra compra para calcular";
  if (forecast.daysRemaining < 0) {
    const late = Math.abs(forecast.daysRemaining);
    return late === 0 ? "acaba hoje" : `passou ${late} ${late === 1 ? "dia" : "dias"}`;
  }
  if (forecast.daysRemaining === 0) return "acaba hoje";
  if (forecast.daysRemaining === 1) return "acaba amanhã";
  return `acaba em ${forecast.daysRemaining} dias`;
}

export function StockAlerts({
  forecasts,
  compact = false,
}: {
  forecasts: UsageForecast[];
  compact?: boolean;
}) {
  const visible = compact ? forecasts.filter((forecast) => forecast.status === "perto" || forecast.status === "acabou") : forecasts;
  if (visible.length === 0) return null;

  return (
    <div className="space-y-3">
      {!compact ? <h2 className="text-lg font-semibold">Quando acaba</h2> : null}
      <ul className="space-y-2">
        {visible.map((forecast) => (
          <li key={forecast.key} className="rounded-xl border bg-card px-4 py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium">{forecast.name}</p>
              <p
                className={
                  forecast.status === "acabou"
                    ? "text-red-600"
                    : forecast.status === "perto"
                      ? "text-amber-700"
                      : "text-muted-foreground"
                }
              >
                {remainingLabel(forecast)}
                {forecast.runsOutAt && forecast.status !== "poucos_dados"
                  ? ` · ${formatIsoDate(forecast.runsOutAt)}`
                  : ""}
              </p>
            </div>
            {forecast.phrase ? (
              <p className="text-muted-foreground">
                {forecast.phrase}
                {forecast.basis ? ` · ${forecast.basis}` : ""}
                {forecast.lastPurchasedAt
                  ? ` · última compra ${formatIsoDate(forecast.lastPurchasedAt)}`
                  : ""}
              </p>
            ) : (
              <p className="text-muted-foreground">Uma compra só. A próxima diz quanto durou.</p>
            )}
          </li>
        ))}
      </ul>
      {compact ? (
        <Link href="/precos" className="text-sm text-muted-foreground hover:underline">
          Ver ritmo e preços
        </Link>
      ) : (
        <p className="text-xs text-muted-foreground">
          A média usa o que já acabou: 7 detergentes que duraram 14 dias são 1 a cada 2 dias. A compra atual segue esse ritmo.
        </p>
      )}
    </div>
  );
}
