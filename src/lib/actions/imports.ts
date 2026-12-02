"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getActiveScope } from "@/lib/scope";
import { getProfile } from "@/lib/actions/profile";
import {
  assignUniqueDedupHashes,
  buildDedupHash,
  lookupInRuleMap,
  stableMerchantKeyFromNormalized,
} from "@/lib/merchants/normalize";
import { splitsFromRule } from "@/lib/splits/calculate";
import type { ParsedTransaction, ParsedInstallmentProjection } from "@/types/database";

interface SplitRuleEntry {
  split_mode: "full" | "equal";
  person_ids: string[];
}

export type ConfirmImportResult =
  | { importId: string | null; importedCount: number; skippedCount: number }
  | { error: string };

function friendlyImportError(message: string): string {
  if (/duplicate key|transactions_dedup_unique|23505/i.test(message)) {
    return "Não foi possível gravar porque há lançamentos iguais na mesma data, valor e estabelecimento.";
  }
  if (/invalid input syntax for type date/i.test(message)) {
    return "Uma das datas está em um formato inválido.";
  }
  return message;
}

export async function confirmImport(params: {
  accountId: string;
  referenceMonth: string;
  fileName: string;
  fileType: "csv" | "pdf";
  filePath?: string;
  transactions: ParsedTransaction[];
  installmentProjections: ParsedInstallmentProjection[];
}): Promise<ConfirmImportResult> {
  const supabase = await createClient();

  try {
    return await saveImport(supabase, params);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro na importação";
    return { error: friendlyImportError(message) };
  }
}

async function saveImport(
  supabase: Awaited<ReturnType<typeof createClient>>,
  params: {
    accountId: string;
    referenceMonth: string;
    fileName: string;
    fileType: "csv" | "pdf";
    filePath?: string;
    transactions: ParsedTransaction[];
    installmentProjections: ParsedInstallmentProjection[];
  }
): Promise<ConfirmImportResult> {
  const profile = await getProfile();
  if (!profile) return { error: "Não autenticado" };

  const { scope, householdId } = getActiveScope(profile);

  const { data: importRow, error: importError } = await supabase
    .from("statement_imports")
    .insert({
      user_id: profile.id,
      household_id: scope === "household" ? householdId : null,
      scope,
      account_id: params.accountId,
      reference_month: params.referenceMonth,
      file_name: params.fileName,
      file_path: params.filePath ?? null,
      file_type: params.fileType,
      status: "processing",
    })
    .select()
    .single();

  if (importError || !importRow) {
    return { error: importError?.message ?? "Erro ao criar importação" };
  }

  const scopeFilter = scope === "household" ? "household_id" : "user_id";
  const scopeId = scope === "household" ? householdId! : profile.id;

  const [{ data: rules }, { data: splitRules }] = await Promise.all([
    supabase
      .from("merchant_rules")
      .select("merchant_key, category_id, account_id")
      .eq(scopeFilter, scopeId),
    supabase
      .from("merchant_split_rules")
      .select("merchant_key, split_mode, person_ids, account_id")
      .eq(scopeFilter, scopeId),
  ]);

  const ruleMap = new Map<string, string>();
  for (const rule of rules ?? []) {
    const merchantKeys = new Set([
      rule.merchant_key,
      stableMerchantKeyFromNormalized(rule.merchant_key),
    ]);
    for (const merchantKey of merchantKeys) {
      const key = rule.account_id ? `${merchantKey}|${rule.account_id}` : merchantKey;
      ruleMap.set(key, rule.category_id);
      if (!ruleMap.has(merchantKey)) {
        ruleMap.set(merchantKey, rule.category_id);
      }
    }
  }

  const splitRuleMap = new Map<string, SplitRuleEntry>();
  for (const rule of splitRules ?? []) {
    const merchantKeys = new Set([
      rule.merchant_key,
      stableMerchantKeyFromNormalized(rule.merchant_key),
    ]);
    const entry = {
      split_mode: rule.split_mode,
      person_ids: rule.person_ids ?? [],
    };
    for (const merchantKey of merchantKeys) {
      const key = rule.account_id ? `${merchantKey}|${rule.account_id}` : merchantKey;
      splitRuleMap.set(key, entry);
      if (!splitRuleMap.has(merchantKey)) {
        splitRuleMap.set(merchantKey, entry);
      }
    }
  }

  const candidates = params.transactions.filter((tx) => !tx.isPayment);
  const dedupHashes = assignUniqueDedupHashes(
    candidates.map((tx) =>
      buildDedupHash({
        accountId: params.accountId,
        cardId: tx.cardId,
        date: tx.date,
        amountCents: tx.amountCents,
        merchantKey: tx.merchantKey,
        installmentCurrent: tx.installmentCurrent,
      })
    )
  );

  const { data: existingRows, error: existingError } = candidates.length
    ? await supabase
        .from("transactions")
        .select("dedup_hash")
        .eq("account_id", params.accountId)
        .in("dedup_hash", dedupHashes)
    : { data: [], error: null };

  if (existingError) {
    await supabase
      .from("statement_imports")
      .update({ status: "error", error_message: existingError.message })
      .eq("id", importRow.id);
    return { error: friendlyImportError(existingError.message) };
  }

  const existingHashes = new Set((existingRows ?? []).map((row) => row.dedup_hash));
  const fresh = candidates
    .map((tx, index) => ({ tx, dedupHash: dedupHashes[index] }))
    .filter((item) => !existingHashes.has(item.dedupHash));

  const rows = fresh.map(({ tx, dedupHash }) => {
    const categoryId =
      lookupInRuleMap(ruleMap, tx.merchantKey, params.accountId, tx.description) ?? null;

    return {
      user_id: profile.id,
      household_id: scope === "household" ? householdId : null,
      scope,
      account_id: params.accountId,
      card_id: tx.cardId ?? null,
      import_id: importRow.id,
      reference_month: tx.referenceMonth ?? params.referenceMonth,
      transaction_date: tx.date,
      description: tx.description,
      merchant_key: tx.merchantKey,
      amount_cents: tx.amountCents,
      installment_current: tx.installmentCurrent,
      installment_total: tx.installmentTotal,
      category_id: categoryId,
      is_payment: tx.isPayment,
      is_iof: tx.isIof,
      auto_categorized: Boolean(categoryId),
      dedup_hash: dedupHash,
    };
  });

  let insertedTransactions: { id: string; merchant_key: string; amount_cents: number }[] = [];

  if (rows.length > 0) {
    const { data: inserted, error: txError } = await supabase
      .from("transactions")
      .insert(rows)
      .select("id, merchant_key, amount_cents");

    if (txError) {
      await supabase
        .from("statement_imports")
        .update({ status: "error", error_message: txError.message })
        .eq("id", importRow.id);
      return { error: friendlyImportError(txError.message) };
    }

    insertedTransactions = inserted ?? [];

    const splitRows: {
      transaction_id: string;
      person_id: string;
      amount_cents: number;
    }[] = [];

    for (const tx of insertedTransactions) {
      const splitRule = lookupInRuleMap(
        splitRuleMap,
        tx.merchant_key,
        params.accountId
      );

      if (!splitRule || splitRule.person_ids.length === 0) continue;

      const splits = splitsFromRule(
        tx.amount_cents,
        splitRule.split_mode,
        splitRule.person_ids
      );

      for (const split of splits) {
        splitRows.push({
          transaction_id: tx.id,
          person_id: split.personId,
          amount_cents: split.amountCents,
        });
      }
    }

    if (splitRows.length > 0) {
      await supabase.from("transaction_splits").insert(splitRows);
    }
  }

  const installmentTransactions = fresh
    .map(({ tx }) => tx)
    .filter((tx) => tx.installmentCurrent && tx.installmentTotal);

  const scheduleRows = rows.length
    ? [
        ...installmentTransactions.map((tx) => ({
          user_id: profile.id,
          household_id: scope === "household" ? householdId : null,
          scope,
          account_id: params.accountId,
          card_id: tx.cardId ?? null,
          transaction_id: null,
          merchant_key: tx.merchantKey,
          description: tx.description,
          installment_amount_cents: tx.amountCents,
          installment_current: tx.installmentCurrent!,
          installment_total: tx.installmentTotal!,
          reference_month: params.referenceMonth,
          source: "transaction" as const,
        })),
        ...params.installmentProjections.map((proj) => ({
          user_id: profile.id,
          household_id: scope === "household" ? householdId : null,
          scope,
          account_id: params.accountId,
          transaction_id: null,
          merchant_key: proj.merchantKey,
          description: proj.description,
          installment_amount_cents: proj.amountCents,
          installment_current: proj.installmentCurrent,
          installment_total: proj.installmentTotal,
          reference_month: params.referenceMonth,
          source: "itau_projection" as const,
        })),
      ]
    : [];

  if (scheduleRows.length > 0) {
    await supabase.from("installment_schedules").insert(scheduleRows);
  }

  await supabase
    .from("statement_imports")
    .update({ status: "done" })
    .eq("id", importRow.id);

  revalidatePath("/cartao/transacoes");
  revalidatePath("/");
  revalidatePath("/planejamento");

  return {
    importId: importRow.id,
    importedCount: rows.length,
    skippedCount: candidates.length - fresh.length,
  };
}
