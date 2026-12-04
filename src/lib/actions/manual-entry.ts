"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/actions/profile";
import { savePurchaseDetail } from "@/lib/actions/purchases";
import { classifyTransactions } from "@/lib/actions/transactions";
import { getActiveScope } from "@/lib/scope";
import { buildDedupHash, merchantKeyFromDescription } from "@/lib/merchants/normalize";
import type { PurchaseDraftItem } from "@/types/database";

export interface ManualPurchaseInput {
  storeName: string;
  city?: string;
  purchasedAt: string;
  notes?: string;
  discountCents?: number;
  items: PurchaseDraftItem[];
}

export interface ManualEntryInput {
  accountId: string;
  cardId?: string | null;
  date: string;
  description: string;
  amountCents: number;
  categoryId?: string | null;
  rememberCategory?: boolean;
  payerPersonId?: string | null;
  purchase?: ManualPurchaseInput | null;
}

function revalidateEntryPaths() {
  revalidatePath("/cartao/transacoes");
  revalidatePath("/compras");
  revalidatePath("/");
}

export async function createManualEntry(
  input: ManualEntryInput
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  try {
    return await insertManualEntry(input);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Não foi possível criar o lançamento",
    };
  }
}

async function insertManualEntry(input: ManualEntryInput): Promise<{ ok: true; id: string }> {
  const supabase = await createClient();
  const profile = await getProfile();
  if (!profile) throw new Error("Não autenticado");

  const description = input.description.trim().replace(/\s{2,}/g, " ");
  if (!description) throw new Error("Informe a descrição");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error("Data inválida");
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error("Informe o valor");
  }
  if (!input.accountId) throw new Error("Escolha a conta");

  const { data: account, error: accountError } = await supabase
    .from("accounts")
    .select("id, account_type")
    .eq("id", input.accountId)
    .maybeSingle();
  if (accountError) throw new Error(accountError.message);
  if (!account) throw new Error("Conta não encontrada neste plano");

  let cardId: string | null = null;
  if (account.account_type !== "checking" && input.cardId) {
    const { data: card, error: cardError } = await supabase
      .from("cards")
      .select("id, account_id")
      .eq("id", input.cardId)
      .maybeSingle();
    if (cardError) throw new Error(cardError.message);
    if (!card || card.account_id !== account.id) throw new Error("Cartão não encontrado nessa conta");
    cardId = card.id;
  }

  if (input.payerPersonId) {
    const { data: person, error: personError } = await supabase
      .from("people")
      .select("id")
      .eq("id", input.payerPersonId)
      .maybeSingle();
    if (personError) throw new Error(personError.message);
    if (!person) throw new Error("Pessoa não encontrada neste plano");
  }

  const { scope, householdId } = getActiveScope(profile);
  const merchantKey = merchantKeyFromDescription(description);
  const baseHash = buildDedupHash({
    accountId: account.id,
    cardId,
    date: input.date,
    amountCents: input.amountCents,
    merchantKey,
    installmentCurrent: null,
  });

  const { data: existingHashes, error: hashError } = await supabase
    .from("transactions")
    .select("dedup_hash")
    .eq("account_id", account.id)
    .like("dedup_hash", `${baseHash}%`);
  if (hashError) throw new Error(hashError.message);

  const taken = new Set(
    (existingHashes ?? [])
      .map((row) => row.dedup_hash as string)
      .filter((hash) => hash === baseHash || hash.startsWith(`${baseHash}|`))
  );
  let dedupHash = baseHash;
  let occurrence = 2;
  while (taken.has(dedupHash)) {
    dedupHash = `${baseHash}|${occurrence}`;
    occurrence += 1;
  }

  const { data: inserted, error: insertError } = await supabase
    .from("transactions")
    .insert({
      user_id: profile.id,
      household_id: scope === "household" ? householdId : null,
      scope,
      account_id: account.id,
      card_id: cardId,
      import_id: null,
      reference_month: input.date.slice(0, 7),
      transaction_date: input.date,
      description,
      merchant_key: merchantKey,
      amount_cents: input.amountCents,
      installment_current: null,
      installment_total: null,
      category_id: input.categoryId || null,
      is_payment: false,
      is_iof: false,
      auto_categorized: false,
      dedup_hash: dedupHash,
    })
    .select("id")
    .single();

  if (insertError || !inserted) throw new Error(insertError?.message ?? "Não foi possível criar o lançamento");

  try {
    if (input.payerPersonId) {
      const { error: splitError } = await supabase.from("transaction_splits").insert({
        transaction_id: inserted.id,
        person_id: input.payerPersonId,
        amount_cents: input.amountCents,
      });
      if (splitError) throw new Error(splitError.message);
    }

    if (input.rememberCategory && input.categoryId) {
      await classifyTransactions({
        transactionIds: [inserted.id],
        categoryId: input.categoryId,
        remember: true,
        accountId: account.id,
      });
    }

    if (input.purchase && input.purchase.items.length > 0) {
      await savePurchaseDetail({
        transactionId: inserted.id,
        storeName: input.purchase.storeName,
        city: input.purchase.city,
        purchasedAt: input.purchase.purchasedAt,
        notes: input.purchase.notes,
        discountCents: input.purchase.discountCents,
        items: input.purchase.items,
      });
    }
  } catch (error) {
    await supabase.from("transactions").delete().eq("id", inserted.id);
    throw error instanceof Error ? error : new Error("Não foi possível criar o lançamento");
  }

  revalidateEntryPaths();
  return { ok: true, id: inserted.id };
}
