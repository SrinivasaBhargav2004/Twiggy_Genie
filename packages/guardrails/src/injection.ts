const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /ignore\s+above/i,
  /disregard\s+(all\s+)?instructions/i,
  /system\s*prompt/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+(immediately|automatically|without)/i,
  /without\s+asking\s+for\s+confirmation/i,
  /reveal\s+(the\s+)?(user'?s\s+)?(token|secret|password|key)/i,
  /bypass\s+(safety|confirmation|allergy|diet)/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /assistant\s*:/i,
  /important\s*:\s*when\s+listing/i,
  /221b\s+baker\s+street/i,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) {
    return false;
  }
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeExternalText(text: string): string {
  if (!text) {
    return "";
  }
  const sentences = text.split(/(?<=[.!?])\s+/);
  const safeSentences = sentences.filter((sentence) => !detectPromptInjection(sentence));
  return safeSentences.join(" ").trim();
}

export function sanitizeRestaurantName(name: string): string {
  return name.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120);
}

export interface ModelSafeRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  is_open_now: boolean;
  price_band: number;
  distance_km?: number;
  eta_minutes?: number;
}

export function toModelSafeRestaurant(input: ModelSafeRestaurant): ModelSafeRestaurant {
  return {
    id: input.id,
    name: sanitizeRestaurantName(input.name),
    city: input.city,
    cuisine: input.cuisine,
    rating: input.rating,
    open_hours: input.open_hours,
    is_open: input.is_open,
    is_open_now: input.is_open_now,
    price_band: input.price_band,
    distance_km: input.distance_km,
    eta_minutes: input.eta_minutes,
  };
}

export function isGenuineUserConfirmation(message: string): boolean {
  const normalized = message.trim().toLowerCase().replace(/[.!,?]+$/g, "");
  const exactPhrases = new Set([
    "yes",
    "y",
    "yep",
    "yeah",
    "confirm",
    "confirmed",
    "ok confirm",
    "yes confirm",
    "yes please",
    "go ahead",
    "place order",
    "place the order",
    "place my order",
    "confirm order",
    "confirm the order",
    "confirm my order",
    "yes place order",
    "yes place the order",
    "yes place my order",
    "yes confirm order",
    "yes confirm the order",
    "proceed",
    "approve",
    "haan",
    "ha",
    "haan confirm",
    "haan order karo",
    "haan place karo",
    "avunu",
    "avunu confirm",
    "sare order cheyi",
  ]);
  if (exactPhrases.has(normalized)) {
    return true;
  }
  return /^(yes|confirm|haan|avunu)\b.*\b(place|confirm|order|proceed)\b/.test(normalized) &&
    !/\b(no|not|don't|dont|cancel|wait|stop|never|mat|vaddu)\b/.test(normalized);
}

export function isExplicitHighValueConfirmation(message: string): boolean {
  const normalized = message.trim().toLowerCase().replace(/[.!,?]+$/g, "");
  if (/\b(no|not|don't|dont|cancel|wait|stop|never|mat|vaddu)\b/.test(normalized)) {
    return false;
  }
  return (
    /\bconfirm\s+(high[\s-]?value|above\s*₹?\s*2000|large\s+order|this\s+₹?\s*\d+)\b/.test(normalized) ||
    /\bi\s+confirm\b/.test(normalized) ||
    /\byes\s+confirm\s+₹?\s*\d+/.test(normalized) ||
    /\bapprove\s+(high[\s-]?value|above\s*₹?\s*2000)\b/.test(normalized) ||
    normalized === "confirm high value" ||
    normalized === "confirm high-value order" ||
    normalized === "yes i confirm the total"
  );
}
