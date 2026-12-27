import type { LanguagePreference } from "@twiggy/shared";

export interface ConversationListedDish {
  index: number;
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  eta_minutes: number;
}

export interface PendingConfirmationState {
  confirmationId: string;
  totalInr: number;
  totalPaise: number;
  requiresHighValue: boolean;
  highValueConfirmationId?: string;
  stage: "AWAITING_CONFIRMATION" | "AWAITING_HIGH_VALUE" | "HIGH_VALUE_READY";
  createdAtTurn: number;
  highValueAckAtTurn?: number;
  expiresAt: string;
}

export interface ConversationState {
  turnIndex: number;
  activeRestaurant?: { id: string; name: string };
  lastListedDishes: ConversationListedDish[];
  lastReferencedDish?: ConversationListedDish;
  budgetInr?: number;
  extraAllergens: string[];
  spicePreference?: number;
  maxEtaMinutes?: number;
  pendingConfirmation?: PendingConfirmationState;
  lastOrderId?: string;
  language?: LanguagePreference;
}

export function createInitialConversationState(): ConversationState {
  return {
    turnIndex: 0,
    lastListedDishes: [],
    extraAllergens: [],
  };
}

export function parseConversationState(raw: unknown): ConversationState {
  if (!raw || typeof raw !== "object") {
    return createInitialConversationState();
  }
  const obj = raw as Partial<ConversationState>;
  return {
    turnIndex: typeof obj.turnIndex === "number" ? obj.turnIndex : 0,
    activeRestaurant: obj.activeRestaurant,
    lastListedDishes: Array.isArray(obj.lastListedDishes) ? obj.lastListedDishes : [],
    lastReferencedDish: obj.lastReferencedDish,
    budgetInr: typeof obj.budgetInr === "number" ? obj.budgetInr : undefined,
    extraAllergens: Array.isArray(obj.extraAllergens) ? obj.extraAllergens : [],
    spicePreference: typeof obj.spicePreference === "number" ? obj.spicePreference : undefined,
    maxEtaMinutes: typeof obj.maxEtaMinutes === "number" ? obj.maxEtaMinutes : undefined,
    pendingConfirmation: obj.pendingConfirmation,
    lastOrderId: typeof obj.lastOrderId === "string" ? obj.lastOrderId : undefined,
    language: obj.language,
  };
}
