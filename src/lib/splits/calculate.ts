export interface SplitInput {
  personId: string;
  amountCents: number;
}

export function splitEqually(
  totalCents: number,
  personIds: string[]
): SplitInput[] {
  if (personIds.length === 0) return [];

  const base = Math.floor(totalCents / personIds.length);
  const remainder = totalCents % personIds.length;

  return personIds.map((personId, index) => ({
    personId,
    amountCents: base + (index < remainder ? 1 : 0),
  }));
}

/** Divide o valor só entre as pessoas escolhidas. Você entra se includeSelf for verdadeiro. */
export function splitAmongParticipants(
  totalCents: number,
  personIds: string[],
  includeSelf: boolean
): { splits: SplitInput[]; selfCents: number } {
  const ids = [...new Set(personIds)];
  if (ids.length === 0 && !includeSelf) {
    return { splits: [], selfCents: totalCents };
  }
  const parts = splitEqually(totalCents, [...ids, ...(includeSelf ? ["__self__"] : [])]);
  const self = parts.find((part) => part.personId === "__self__");
  return {
    splits: parts.filter((part) => part.personId !== "__self__"),
    selfCents: self?.amountCents ?? 0,
  };
}

/** Divide entre você + outras pessoas; retorna splits só para os outros. */
export function splitEquallyAmongOthers(
  totalCents: number,
  otherPersonIds: string[]
): SplitInput[] {
  if (otherPersonIds.length === 0) return [];

  const participants = otherPersonIds.length + 1;
  const base = Math.floor(totalCents / participants);
  const remainder = totalCents % participants;

  return otherPersonIds.map((personId, index) => ({
    personId,
    amountCents: base + (index < remainder ? 1 : 0),
  }));
}

/** O valor inteiro ficou entre duas ou mais pessoas. Não é dinheiro que alguém deve a você. */
export function isCostDivision(totalCents: number, amounts: number[]): boolean {
  if (amounts.length < 2) return false;
  return amounts.reduce((sum, amount) => sum + amount, 0) === totalCents;
}

export function selfShareCents(totalCents: number, splits: SplitInput[]): number {
  const others = splits.reduce((sum, s) => sum + s.amountCents, 0);
  return totalCents - others;
}

export function splitsFromRule(
  amountCents: number,
  mode: "full" | "equal",
  personIds: string[]
): SplitInput[] {
  if (personIds.length === 0) return [];
  if (mode === "full") return splitFull(personIds[0], amountCents);
  return splitEquallyAmongOthers(amountCents, personIds);
}

export function splitFull(personId: string, totalCents: number): SplitInput[] {
  return [{ personId, amountCents: totalCents }];
}

export function validateSplits(
  totalCents: number,
  splits: SplitInput[]
): { valid: boolean; error?: string } {
  if (splits.length === 0) {
    return { valid: true };
  }

  const personIds = splits.map((s) => s.personId);
  if (new Set(personIds).size !== personIds.length) {
    return { valid: false, error: "Pessoa duplicada na divisão" };
  }

  for (const split of splits) {
    if (split.amountCents <= 0) {
      return { valid: false, error: "Valores devem ser maiores que zero" };
    }
  }

  const sum = splits.reduce((acc, s) => acc + s.amountCents, 0);
  if (sum > totalCents) {
    return { valid: false, error: "Soma dos valores excede o total da transação" };
  }

  return { valid: true };
}
