import { DEFAULT_HIGH_VALUE_THRESHOLD_PAISE, formatInr } from "@twiggy/shared";

export interface BudgetCheckResult {
  withinBudget: boolean;
  withinDefaultBudget: boolean;
  requiresHighValueConfirmation: boolean;
  warning?: string;
  exceededByPaise: number;
}

export function checkBudget(
  totalPaise: number,
  defaultBudgetPaise: number | null,
  explicitBudgetPaise?: number | null,
  highValueThresholdPaise = DEFAULT_HIGH_VALUE_THRESHOLD_PAISE,
): BudgetCheckResult {
  const requiresHighValueConfirmation = totalPaise > highValueThresholdPaise;
  const effectiveDefault = defaultBudgetPaise ?? null;
  const withinDefaultBudget = effectiveDefault === null ? true : totalPaise <= effectiveDefault;
  const activeLimit = explicitBudgetPaise ?? effectiveDefault;
  const withinBudget = activeLimit === null ? true : totalPaise <= activeLimit;
  const exceededByPaise = activeLimit !== null && totalPaise > activeLimit ? totalPaise - activeLimit : 0;

  let warning: string | undefined;
  if (explicitBudgetPaise !== undefined && explicitBudgetPaise !== null && totalPaise > explicitBudgetPaise) {
    warning = `Total ${formatInr(totalPaise)} exceeds explicit budget ${formatInr(explicitBudgetPaise)} by ${formatInr(totalPaise - explicitBudgetPaise)}.`;
  } else if (effectiveDefault !== null && totalPaise > effectiveDefault) {
    warning = `Total ${formatInr(totalPaise)} exceeds saved default budget ${formatInr(effectiveDefault)} by ${formatInr(totalPaise - effectiveDefault)}.`;
  } else if (requiresHighValueConfirmation) {
    warning = `Total ${formatInr(totalPaise)} exceeds ${formatInr(highValueThresholdPaise)} and requires a separate explicit high-value confirmation.`;
  }

  return {
    withinBudget,
    withinDefaultBudget,
    requiresHighValueConfirmation,
    warning,
    exceededByPaise,
  };
}
