import type { DietPreference, VegType } from "@twiggy/shared";

const DIET_STRICTNESS: Record<DietPreference, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export function resolveEffectiveDiet(
  savedDiet: DietPreference,
  requestedDiet?: DietPreference,
): DietPreference {
  if (!requestedDiet) {
    return savedDiet;
  }
  return DIET_STRICTNESS[requestedDiet] >= DIET_STRICTNESS[savedDiet]
    ? requestedDiet
    : savedDiet;
}

export interface DietCheckInput {
  vegType: string;
  jainFriendly: boolean;
}

export interface DietCheckResult {
  allowed: boolean;
  reason?: string;
}

export function checkDishDiet(dish: DietCheckInput, effectiveDiet: DietPreference): DietCheckResult {
  const normalizedVegType = dish.vegType as VegType;
  if (normalizedVegType !== "veg" && normalizedVegType !== "egg" && normalizedVegType !== "nonveg") {
    return {
      allowed: false,
      reason: "Dietary classification is unknown and cannot be verified as safe.",
    };
  }
  if (effectiveDiet === "jain") {
    if (normalizedVegType !== "veg" || dish.jainFriendly !== true) {
      return {
        allowed: false,
        reason: "Dish is not verified Jain-friendly.",
      };
    }
    return { allowed: true };
  }
  if (effectiveDiet === "veg") {
    if (normalizedVegType !== "veg") {
      return {
        allowed: false,
        reason: `Dish is ${normalizedVegType} and violates vegetarian restriction.`,
      };
    }
    return { allowed: true };
  }
  if (effectiveDiet === "eggetarian") {
    if (normalizedVegType === "nonveg") {
      return {
        allowed: false,
        reason: "Dish is non-vegetarian and violates eggetarian restriction.",
      };
    }
    return { allowed: true };
  }
  return { allowed: true };
}
