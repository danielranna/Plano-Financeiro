export interface FixedCostChoice {
  id: string;
  label: string;
  estimatedCents: number;
}

export interface FixedCostShare {
  name: string;
  amountCents: number;
}

export interface FixedCostTransaction {
  id: string;
  description: string;
  date: string;
  amountCents: number;
  fixedEntryId: string | null;
  shares?: FixedCostShare[];
}

export function compareFixedCost(estimatedCents: number, actualCents: number) {
  return {
    estimatedCents,
    actualCents,
    differenceCents: actualCents - estimatedCents,
  };
}

export function splitByExpenseKind<T extends { fixedEntryId: string | null }>(rows: T[]) {
  return {
    fixed: rows.filter((row) => Boolean(row.fixedEntryId)),
    variable: rows.filter((row) => !row.fixedEntryId),
  };
}

export function fixedCostBoards(choices: FixedCostChoice[], transactions: FixedCostTransaction[]) {
  return choices.map((choice) => {
    const linked = transactions.filter((row) => row.fixedEntryId === choice.id);
    const actualCents = linked.reduce((sum, row) => sum + row.amountCents, 0);
    return {
      ...choice,
      ...compareFixedCost(choice.estimatedCents, actualCents),
      transactions: linked,
    };
  });
}
