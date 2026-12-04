"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getOrCreateBudgetMonth } from "@/lib/actions/budget";
import { getCashFlowEntries } from "@/lib/actions/cash-flow";
import { getProfile } from "@/lib/actions/profile";
import { deletePurchaseDetail } from "@/lib/actions/purchases";
import { getActiveScope } from "@/lib/scope";
import type { FixedCostChoice } from "@/lib/fixed-costs/compare";

function missingFixedLink(error: { code?: string; message: string }) {
  return (
    error.code === "42703" ||
    error.code === "PGRST200" ||
    /fixed_entry/i.test(error.message) ||
    /cash_flow_entries/i.test(error.message)
  );
}

function migrationError() {
  return new Error("Rode a migration 016_transaction_fixed_cost.sql no Supabase para ligar lançamentos aos custos fixos.");
}

function revalidateFixedPaths() {
  revalidatePath("/cartao/transacoes");
  revalidatePath("/compras");
  revalidatePath("/fixos");
  revalidatePath("/relatorio");
  revalidatePath("/");
}

export async function listFixedChoices(referenceMonth: string): Promise<FixedCostChoice[]> {
  if (!/^\d{4}-\d{2}$/.test(referenceMonth)) return [];
  const profile = await getProfile();
  if (!profile) return [];

  const [year, month] = referenceMonth.split("-").map(Number);
  const budget = await getOrCreateBudgetMonth(year, month);
  const entries = await getCashFlowEntries(budget.id, year, month);
  return entries
    .filter((entry) => entry.type === "fixed_expense")
    .map((entry) => ({
      id: entry.id,
      label: entry.label,
      estimatedCents: entry.amount_cents ?? 0,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export async function getFixedAssignment(transactionId: string): Promise<FixedCostChoice | null> {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) return null;

  const { scope, householdId } = getActiveScope(profile);
  let query = supabase
    .from("transactions")
    .select("fixed_entry_id, fixed_entry:cash_flow_entries(id, label, amount_cents)")
    .eq("id", transactionId);
  if (scope === "household" && householdId) {
    query = query.eq("scope", "household").eq("household_id", householdId);
  } else {
    query = query.eq("scope", "personal").eq("user_id", profile.id);
  }

  const { data, error } = await query.maybeSingle();
  if (error) {
    if (missingFixedLink(error)) return null;
    throw new Error(error.message);
  }
  if (!data?.fixed_entry_id) return null;

  const raw = data.fixed_entry as
    | { id: string; label: string; amount_cents: number | null }
    | { id: string; label: string; amount_cents: number | null }[]
    | null;
  const entry = Array.isArray(raw) ? raw[0] : raw;
  if (!entry) return null;
  return {
    id: entry.id,
    label: entry.label,
    estimatedCents: entry.amount_cents ?? 0,
  };
}

export async function assignTransactionToFixedCost(input: { transactionId: string; fixedEntryId: string }) {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) throw new Error("Não autenticado");

  const { data: entry, error: entryError } = await supabase
    .from("cash_flow_entries")
    .select("id, type")
    .eq("id", input.fixedEntryId)
    .maybeSingle();
  if (entryError) throw new Error(entryError.message);
  if (!entry || entry.type !== "fixed_expense") throw new Error("Escolha uma despesa fixa do planejamento");

  const { data: updated, error } = await supabase
    .from("transactions")
    .update({ fixed_entry_id: entry.id })
    .eq("id", input.transactionId)
    .select("id")
    .maybeSingle();
  if (error) {
    if (missingFixedLink(error)) throw migrationError();
    throw new Error(error.message);
  }
  if (!updated) throw new Error("Lançamento não encontrado neste plano");

  await deletePurchaseDetail(input.transactionId);
  revalidateFixedPaths();
}

export async function clearTransactionFixedCost(transactionId: string) {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) throw new Error("Não autenticado");

  const { error } = await supabase
    .from("transactions")
    .update({ fixed_entry_id: null })
    .eq("id", transactionId);
  if (error) {
    if (missingFixedLink(error)) throw migrationError();
    throw new Error(error.message);
  }
  revalidateFixedPaths();
}
