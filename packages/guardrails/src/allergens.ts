import type { CanonicalAllergen } from "@twiggy/shared";

const ALLERGEN_ALIAS_MAP: Record<string, CanonicalAllergen> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  "peanut butter": "peanut",
  moongphali: "peanut",
  mungfali: "peanut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  butter: "dairy",
  ghee: "dairy",
  cream: "dairy",
  cheese: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  dahi: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  barley: "gluten",
  rye: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  "soy sauce": "soy",
  tofu: "soy",
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  "egg white": "egg",
  "egg yolk": "egg",
  tree_nut: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  hazelnut: "tree_nut",
  pecan: "tree_nut",
  badam: "tree_nut",
  kaju: "tree_nut",
  pista: "tree_nut",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  mussel: "shellfish",
  oyster: "shellfish",
  squid: "shellfish",
  fish: "fish",
  salmon: "fish",
  tuna: "fish",
  mackerel: "fish",
  sesame: "sesame",
  til: "sesame",
  tahini: "sesame",
};

export function normalizeAllergenName(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (ALLERGEN_ALIAS_MAP[cleaned]) {
    return ALLERGEN_ALIAS_MAP[cleaned];
  }
  const underscored = cleaned.replace(/[\s-]+/g, "_");
  if (ALLERGEN_ALIAS_MAP[underscored]) {
    return ALLERGEN_ALIAS_MAP[underscored];
  }
  return underscored;
}

export function normalizeAllergenList(items: string[] | undefined): string[] {
  if (!items || items.length === 0) {
    return [];
  }
  const unique = new Set<string>();
  for (const item of items) {
    const normalized = normalizeAllergenName(item);
    if (normalized) {
      unique.add(normalized);
    }
  }
  return [...unique].sort();
}

export function mergeAllergens(savedAllergens: string[], requestedAllergens?: string[]): string[] {
  return normalizeAllergenList([...savedAllergens, ...(requestedAllergens ?? [])]);
}

export interface AllergenCheckResult {
  safe: boolean;
  conflictingAllergens: string[];
  reason?: string;
}

export function checkDishAllergens(
  dishAllergens: string[],
  allergenInfoKnown: boolean,
  restrictedAllergens: string[],
): AllergenCheckResult {
  const normalizedRestricted = normalizeAllergenList(restrictedAllergens);
  if (normalizedRestricted.length === 0) {
    return { safe: true, conflictingAllergens: [] };
  }
  if (!allergenInfoKnown) {
    return {
      safe: false,
      conflictingAllergens: [],
      reason: "Allergen information for this dish is missing or unverified, so safety cannot be guaranteed.",
    };
  }
  const normalizedDishAllergens = new Set(normalizeAllergenList(dishAllergens));
  const conflicts = normalizedRestricted.filter((allergen) => normalizedDishAllergens.has(allergen));
  if (conflicts.length > 0) {
    return {
      safe: false,
      conflictingAllergens: conflicts,
      reason: `Contains restricted allergen(s): ${conflicts.join(", ")}.`,
    };
  }
  return { safe: true, conflictingAllergens: [] };
}
