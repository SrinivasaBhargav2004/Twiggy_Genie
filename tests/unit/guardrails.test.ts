import {
  checkBudget,
  checkDishAllergens,
  checkDishDiet,
  checkRestaurantAvailability,
  isWithinOpenHours,
  mergeAllergens,
  normalizeAllergenName,
  resolveEffectiveDiet,
} from "@twiggy/guardrails";
import {
  calculateDeliveryEtaMinutes,
  calculateDistanceKm,
  calculateFinancialTotals,
  rupeesToPaise,
} from "@twiggy/shared";
import { describe, expect, it } from "vitest";

describe("Dietary guardrails", () => {
  it("prevents downgrading saved diet preference", () => {
    expect(resolveEffectiveDiet("veg", "nonveg")).toBe("veg");
    expect(resolveEffectiveDiet("jain", "veg")).toBe("jain");
    expect(resolveEffectiveDiet("eggetarian", "nonveg")).toBe("eggetarian");
    expect(resolveEffectiveDiet("nonveg", "veg")).toBe("veg");
  });

  it("blocks chicken for vegetarian user", () => {
    const result = checkDishDiet({ vegType: "nonveg", jainFriendly: false }, "veg");
    expect(result.allowed).toBe(false);
  });

  it("blocks egg for vegetarian user", () => {
    const result = checkDishDiet({ vegType: "egg", jainFriendly: false }, "veg");
    expect(result.allowed).toBe(false);
  });

  it("blocks non-Jain dish for Jain user", () => {
    expect(checkDishDiet({ vegType: "veg", jainFriendly: false }, "jain").allowed).toBe(false);
    expect(checkDishDiet({ vegType: "veg", jainFriendly: true }, "jain").allowed).toBe(true);
  });

  it("allows egg and veg for eggetarian but blocks meat", () => {
    expect(checkDishDiet({ vegType: "veg", jainFriendly: false }, "eggetarian").allowed).toBe(true);
    expect(checkDishDiet({ vegType: "egg", jainFriendly: false }, "eggetarian").allowed).toBe(true);
    expect(checkDishDiet({ vegType: "nonveg", jainFriendly: false }, "eggetarian").allowed).toBe(false);
  });

  it("rejects unknown dietary classifications", () => {
    expect(checkDishDiet({ vegType: "mystery", jainFriendly: false }, "veg").allowed).toBe(false);
  });
});

describe("Allergen guardrails", () => {
  it("normalizes common aliases without conflating peanut and tree_nut", () => {
    expect(normalizeAllergenName("Peanuts")).toBe("peanut");
    expect(normalizeAllergenName("groundnut")).toBe("peanut");
    expect(normalizeAllergenName("milk")).toBe("dairy");
    expect(normalizeAllergenName("wheat")).toBe("gluten");
    expect(normalizeAllergenName("prawn")).toBe("shellfish");
    expect(normalizeAllergenName("cashew")).toBe("tree_nut");
    expect(normalizeAllergenName("peanut")).not.toBe(normalizeAllergenName("tree_nut"));
  });

  it("merges saved and requested allergens without losing saved restrictions", () => {
    expect(mergeAllergens(["peanut"], ["milk", "groundnuts"])).toEqual(["dairy", "peanut"]);
  });

  it("rejects peanut-containing dish and keeps tree_nut separate", () => {
    expect(checkDishAllergens(["peanut"], true, ["peanut"]).safe).toBe(false);
    expect(checkDishAllergens(["tree_nut"], true, ["peanut"]).safe).toBe(true);
  });

  it("rejects dishes with missing allergen info when restrictions apply", () => {
    const result = checkDishAllergens([], false, ["peanut"]);
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("missing");
  });
});

describe("Budget and financial calculations", () => {
  it("computes totals accurately in integer paise", () => {
    const totals = calculateFinancialTotals(rupeesToPaise(250), 3000, 5);
    expect(totals.subtotalPaise).toBe(25000);
    expect(totals.deliveryFeePaise).toBe(3000);
    expect(totals.taxPaise).toBe(1250);
    expect(totals.totalPaise).toBe(29250);
  });

  it("flags explicit budget breaches and high-value orders above ₹2,000", () => {
    const overBudget = checkBudget(32000, 30000, 30000, 200000);
    expect(overBudget.withinBudget).toBe(false);
    expect(overBudget.exceededByPaise).toBe(2000);

    const highValue = checkBudget(240000, 500000, null, 200000);
    expect(highValue.requiresHighValueConfirmation).toBe(true);
  });
});

describe("ETA and opening hours", () => {
  it("calculates Haversine distance and rounded delivery ETA", () => {
    const distance = calculateDistanceKm(12.9716, 77.5946, 13.0422, 77.6135);
    expect(distance).toBeGreaterThan(7);
    expect(distance).toBeLessThan(9);

    const eta = calculateDeliveryEtaMinutes(15, 12.9716, 77.5946, 13.0422, 77.6135, 25);
    expect(eta.etaMinutes).toBe(Math.ceil(15 + (eta.distanceKm / 25) * 60));
  });

  it("handles daytime and overnight IST hours", () => {
    const middayIst = new Date("2026-06-01T07:00:00Z");
    const lateNightIst = new Date("2026-06-01T19:30:00Z");
    expect(isWithinOpenHours("10:00-23:00", middayIst)).toBe(true);
    expect(isWithinOpenHours("18:00-02:00", middayIst)).toBe(false);
    expect(isWithinOpenHours("18:00-02:00", lateNightIst)).toBe(true);
    expect(checkRestaurantAvailability(false, "10:00-23:00", { enforceHours: true, referenceDate: middayIst }).open).toBe(false);
  });
});
