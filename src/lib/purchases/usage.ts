import { compareKey } from "@/lib/purchases/prices";

export interface UsageSample {
  name: string;
  date: string;
  quantity: number;
  unit: string;
}

export type StockStatus = "poucos_dados" | "ok" | "perto" | "acabou";

export interface UsageForecast {
  key: string;
  name: string;
  unit: string;
  purchaseCount: number;
  consumedQuantity: number;
  spanDays: number;
  everyDays: number | null;
  phrase: string | null;
  basis: string | null;
  lastPurchasedAt: string;
  lastQuantity: number;
  daysRemaining: number | null;
  runsOutAt: string | null;
  status: StockStatus;
}

function dayNumber(iso: string): number {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return Math.floor(Date.UTC(year, (month || 1) - 1, day || 1) / 86_400_000);
}

function daysBetween(fromIso: string, toIso: string): number {
  return dayNumber(toIso) - dayNumber(fromIso);
}

function addDays(iso: string, days: number): string {
  const utc = dayNumber(iso) * 86_400_000 + Math.round(days) * 86_400_000;
  return new Date(utc).toISOString().slice(0, 10);
}

function formatQuantity(quantity: number): string {
  if (Number.isInteger(quantity)) return String(quantity);
  return quantity.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

/** 7 unidades em 14 dias → "1 a cada 2 dias". */
export function formatUsagePhrase(quantity: number, days: number): string {
  if (quantity <= 0 || days <= 0) return "";
  const every = days / quantity;
  if (every >= 1.5) {
    const rounded = Math.max(2, Math.round(every));
    return `1 a cada ${rounded} dias`;
  }
  const perDay = Math.round((quantity / days) * 10) / 10;
  if (Math.abs(perDay - 1) < 0.05) return "1 por dia";
  return `${perDay.toLocaleString("pt-BR")} por dia`;
}

function toCanonical(unit: string, quantity: number): { unit: string; quantity: number } {
  if (unit === "g") return { unit: "kg", quantity: quantity / 1000 };
  if (unit === "ml") return { unit: "l", quantity: quantity / 1000 };
  return { unit, quantity };
}

export function usageForecasts(samples: UsageSample[], today: string): UsageForecast[] {
  const groups = new Map<string, Array<{ name: string; date: string; quantity: number; unit: string }>>();

  for (const sample of samples) {
    const measured = toCanonical(sample.unit, sample.quantity);
    if (!(measured.quantity > 0) || !sample.name.trim()) continue;
    const key = `${compareKey(sample.name)}|${measured.unit}`;
    const list = groups.get(key) ?? [];
    list.push({
      name: sample.name.trim(),
      date: sample.date.slice(0, 10),
      quantity: measured.quantity,
      unit: measured.unit,
    });
    groups.set(key, list);
  }

  const forecasts: UsageForecast[] = [];

  for (const [key, rows] of groups) {
    const byDate = new Map<string, { name: string; quantity: number; unit: string }>();
    for (const row of rows) {
      const current = byDate.get(row.date);
      if (current) current.quantity += row.quantity;
      else byDate.set(row.date, { name: row.name, quantity: row.quantity, unit: row.unit });
    }
    const series = [...byDate.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, value]) => ({ date, ...value }));
    const last = series[series.length - 1];

    const empty: UsageForecast = {
      key,
      name: last.name,
      unit: last.unit,
      purchaseCount: series.length,
      consumedQuantity: 0,
      spanDays: 0,
      everyDays: null,
      phrase: null,
      basis: null,
      lastPurchasedAt: last.date,
      lastQuantity: last.quantity,
      daysRemaining: null,
      runsOutAt: null,
      status: "poucos_dados",
    };

    if (series.length < 2) {
      forecasts.push(empty);
      continue;
    }

    const consumedQuantity = series.slice(0, -1).reduce((sum, row) => sum + row.quantity, 0);
    const spanDays = daysBetween(series[0].date, last.date);
    if (consumedQuantity <= 0 || spanDays <= 0) {
      forecasts.push(empty);
      continue;
    }

    const everyDays = spanDays / consumedQuantity;
    const lastsDays = last.quantity * everyDays;
    const daysSince = daysBetween(last.date, today);
    const daysRemaining = Math.round(lastsDays - daysSince);
    const nearWindow = Math.max(2, Math.round(lastsDays * 0.2));
    const status: StockStatus = daysRemaining < 0 ? "acabou" : daysRemaining <= nearWindow ? "perto" : "ok";

    forecasts.push({
      key,
      name: last.name,
      unit: last.unit,
      purchaseCount: series.length,
      consumedQuantity,
      spanDays,
      everyDays,
      phrase: formatUsagePhrase(consumedQuantity, spanDays),
      basis: `${formatQuantity(consumedQuantity)} ${last.unit} duraram ${spanDays} ${spanDays === 1 ? "dia" : "dias"}`,
      lastPurchasedAt: last.date,
      lastQuantity: last.quantity,
      daysRemaining,
      runsOutAt: addDays(today, daysRemaining),
      status,
    });
  }

  const rank: Record<StockStatus, number> = { acabou: 0, perto: 1, ok: 2, poucos_dados: 3 };
  return forecasts.sort(
    (a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name, "pt-BR")
  );
}
