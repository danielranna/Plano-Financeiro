"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { assignSplits, clearSplits } from "@/lib/actions/splits";
import {
  selfShareCents,
  splitAmongParticipants,
  splitEqually,
  splitEquallyAmongOthers,
  splitFull,
  validateSplits,
} from "@/lib/splits/calculate";
import type { Person, Transaction } from "@/types/database";
import { centsToMoneyInput, formatCurrency, parseMoneyInputToCents } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

type SplitMode = "none" | "shared" | "full" | "equal" | "custom";

export function SplitDialog({
  open,
  onOpenChange,
  transactions,
  people,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transactions: Transaction[];
  people: Person[];
}) {
  const [mode, setMode] = useState<SplitMode>("shared");
  const [fullPersonId, setFullPersonId] = useState(people[0]?.id ?? "");
  const [equalPersonIds, setEqualPersonIds] = useState<string[]>([]);
  const [sharedPersonIds, setSharedPersonIds] = useState<string[]>([]);
  const [includeSelf, setIncludeSelf] = useState(false);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState(true);
  const [pending, startTransition] = useTransition();

  const singleTx = transactions.length === 1 ? transactions[0] : null;
  const totalCents = transactions.reduce((sum, tx) => sum + tx.amount_cents, 0);

  useEffect(() => {
    if (!open) return;
    if (!singleTx) {
      setMode("full");
      return;
    }
    const existing = singleTx.splits ?? [];
    if (existing.length === 0) {
      setSharedPersonIds([]);
      setIncludeSelf(false);
      setMode("shared");
      return;
    }
    const covered = existing.reduce((sum, split) => sum + split.amount_cents, 0);
    const selfIn = covered < singleTx.amount_cents;
    const amounts = [
      ...existing.map((split) => split.amount_cents),
      ...(selfIn ? [singleTx.amount_cents - covered] : []),
    ].sort((a, b) => a - b);
    const expected = splitEqually(
      singleTx.amount_cents,
      amounts.map((_, index) => String(index))
    )
      .map((part) => part.amountCents)
      .sort((a, b) => a - b);
    const equal = amounts.length === expected.length && amounts.every((value, index) => value === expected[index]);
    setSharedPersonIds(existing.map((split) => split.person_id));
    setIncludeSelf(selfIn);
    if (equal) {
      setMode("shared");
      return;
    }
    setMode("custom");
    setCustomAmounts(
      Object.fromEntries(existing.map((split) => [split.person_id, centsToMoneyInput(split.amount_cents)]))
    );
  }, [open, singleTx]);

  const preview = useMemo(() => {
    if (mode === "none") return [];
    if (mode === "full" && fullPersonId && singleTx) {
      return splitFull(fullPersonId, singleTx.amount_cents);
    }
    if (mode === "full" && fullPersonId && transactions.length > 1) {
      return [{ personId: fullPersonId, amountCents: totalCents }];
    }
    if (mode === "equal" && equalPersonIds.length > 0 && singleTx) {
      return splitEquallyAmongOthers(singleTx.amount_cents, equalPersonIds);
    }
    if (mode === "shared" && singleTx && (sharedPersonIds.length > 0 || includeSelf)) {
      return splitAmongParticipants(singleTx.amount_cents, sharedPersonIds, includeSelf).splits;
    }
    if (mode === "custom" && singleTx) {
      return people
        .filter((p) => customAmounts[p.id])
        .map((p) => ({
          personId: p.id,
          amountCents: parseMoneyInputToCents(customAmounts[p.id]),
        }))
        .filter((s) => s.amountCents > 0);
    }
    return [];
  }, [mode, fullPersonId, equalPersonIds, sharedPersonIds, includeSelf, customAmounts, singleTx, transactions.length, totalCents, people]);

  const selfShare = singleTx ? selfShareCents(singleTx.amount_cents, preview) : null;

  function toggleEqualPerson(personId: string, checked: boolean) {
    setEqualPersonIds((prev) =>
      checked ? [...prev, personId] : prev.filter((id) => id !== personId)
    );
  }

  function buildRememberParams() {
    if (!singleTx || !remember || mode === "custom" || mode === "none") return {};

    if (mode === "full" && fullPersonId) {
      return {
        remember: true,
        splitMode: "full" as const,
        personIds: [fullPersonId],
        merchantKey: singleTx.merchant_key,
        accountId: singleTx.account_id,
      };
    }

    if (mode === "equal" && equalPersonIds.length > 0) {
      return {
        remember: true,
        splitMode: "equal" as const,
        personIds: equalPersonIds,
        merchantKey: singleTx.merchant_key,
        accountId: singleTx.account_id,
      };
    }

    return {};
  }

  function handleSave() {
    startTransition(async () => {
      try {
        if (mode === "none") {
          await clearSplits(transactions.map((t) => t.id));
          toast.success("Reembolso removido");
          onOpenChange(false);
          return;
        }

        if (transactions.length > 1) {
          if (mode === "custom" || mode === "shared") {
            toast.error("Essa divisão funciona com um lançamento por vez");
            return;
          }
          if (mode === "full") {
            if (!fullPersonId) {
              toast.error("Selecione uma pessoa");
              return;
            }
            for (const tx of transactions) {
              await assignSplits({
                transactionIds: [tx.id],
                splits: splitFull(fullPersonId, tx.amount_cents),
              });
            }
          } else if (mode === "equal") {
            if (equalPersonIds.length === 0) {
              toast.error("Selecione ao menos uma pessoa");
              return;
            }
            for (const tx of transactions) {
              await assignSplits({
                transactionIds: [tx.id],
                splits: splitEquallyAmongOthers(tx.amount_cents, equalPersonIds),
              });
            }
          }
          toast.success("Divisão salva");
          onOpenChange(false);
          return;
        }

        if (!singleTx) return;

        let splits = preview;
        const validation = validateSplits(singleTx.amount_cents, splits);
        if (!validation.valid) {
          toast.error(validation.error ?? "Divisão inválida");
          return;
        }

        if (mode === "full" && fullPersonId) {
          splits = splitFull(fullPersonId, singleTx.amount_cents);
        } else if (mode === "equal" && equalPersonIds.length > 0) {
          splits = splitEquallyAmongOthers(singleTx.amount_cents, equalPersonIds);
        } else if (mode === "shared") {
          if (sharedPersonIds.length === 0 && !includeSelf) {
            toast.error("Escolha quem entra na divisão");
            return;
          }
          splits = splitAmongParticipants(singleTx.amount_cents, sharedPersonIds, includeSelf).splits;
        }

        await assignSplits({
          transactionIds: [singleTx.id],
          splits,
          ...buildRememberParams(),
        });
        toast.success("Divisão salva");
        onOpenChange(false);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Erro ao atribuir");
      }
    });
  }

  if (people.length === 0) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dividir valor</DialogTitle>
            <DialogDescription>
              Cadastre o pai e o tio em Configurações antes de dividir um lançamento.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  const canRemember = singleTx && (mode === "full" || mode === "equal");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
            <DialogTitle>Dividir valor</DialogTitle>
          <DialogDescription>
            {transactions.length === 1
              ? `${transactions[0].description} — ${formatCurrency(transactions[0].amount_cents)}`
              : `${transactions.length} transações selecionadas`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Modo</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as SplitMode)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="shared">Dividir entre pessoas</SelectItem>
                <SelectItem value="none">Valor inteiro comigo</SelectItem>
                <SelectItem value="full">100% para uma pessoa</SelectItem>
                <SelectItem value="equal">Metade comigo e metade com outros</SelectItem>
                {transactions.length === 1 ? (
                  <SelectItem value="custom">Valores customizados</SelectItem>
                ) : null}
              </SelectContent>
            </Select>
          </div>

          {mode === "full" ? (
            <div className="space-y-2">
              <Label>Pessoa</Label>
              <Select value={fullPersonId} onValueChange={setFullPersonId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {people.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {mode === "shared" && singleTx ? (
            <div className="space-y-2">
              <Label>Quem divide este valor</Label>
              <p className="text-xs text-muted-foreground">
                No boleto da luz, marque o pai e o tio. Cada um fica com a metade, e nada sobra com você.
              </p>
              {people.map((person) => (
                <div key={person.id} className="flex items-center gap-2">
                  <Checkbox
                    checked={sharedPersonIds.includes(person.id)}
                    onCheckedChange={(checked) =>
                      setSharedPersonIds((prev) =>
                        checked ? [...prev, person.id] : prev.filter((id) => id !== person.id)
                      )
                    }
                  />
                  <span>{person.name}</span>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <Checkbox
                  id="include-self"
                  checked={includeSelf}
                  onCheckedChange={(checked) => setIncludeSelf(Boolean(checked))}
                />
                <Label htmlFor="include-self">Eu também entro na divisão</Label>
              </div>
            </div>
          ) : null}

          {mode === "equal" ? (
            <div className="space-y-2">
              <Label>Dividir com (você entra automaticamente)</Label>
              {people.map((person) => (
                <div key={person.id} className="flex items-center gap-2">
                  <Checkbox
                    checked={equalPersonIds.includes(person.id)}
                    onCheckedChange={(checked) =>
                      toggleEqualPerson(person.id, Boolean(checked))
                    }
                  />
                  <span>{person.name}</span>
                </div>
              ))}
            </div>
          ) : null}

          {mode === "custom" && singleTx ? (
            <div className="space-y-2">
              <Label>Valor por pessoa</Label>
              {people.map((person) => (
                <div key={person.id} className="flex items-center gap-2">
                  <span className="w-24 text-sm">{person.name}</span>
                  <Input
                    placeholder="0,00"
                    value={customAmounts[person.id] ?? ""}
                    onChange={(e) =>
                      setCustomAmounts((prev) => ({
                        ...prev,
                        [person.id]: e.target.value,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          ) : null}

          {preview.length > 0 ||
          ((mode === "equal" || mode === "shared") && selfShare !== null && selfShare > 0) ? (
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <p className="font-medium">Preview</p>
              {preview.map((split) => {
                const person = people.find((p) => p.id === split.personId);
                return (
                  <p key={split.personId}>
                    {person?.name}: {formatCurrency(split.amountCents)}
                  </p>
                );
              })}
              {selfShare !== null && selfShare > 0 ? (
                <p>Você: {formatCurrency(selfShare)}</p>
              ) : null}
              {mode === "shared" && selfShare === 0 ? (
                <p>Nada deste valor fica com você.</p>
              ) : null}
            </div>
          ) : null}

          {canRemember ? (
            <div className="flex items-center gap-2">
              <Checkbox
                id="remember-split"
                checked={remember}
                onCheckedChange={(checked) => setRemember(Boolean(checked))}
              />
              <Label htmlFor="remember-split">Lembrar para este estabelecimento</Label>
            </div>
          ) : null}

          <Button onClick={handleSave} disabled={pending} className="w-full">
            Salvar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
