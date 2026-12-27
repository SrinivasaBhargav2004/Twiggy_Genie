export const DATASET_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export type DatasetCity = (typeof DATASET_CITIES)[number];

export const CITY_REFERENCE_COORDS: Record<DatasetCity, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871, defaultAddress: "MG Road, Bengaluru, Karnataka" },
  Mumbai: { lat: 19.05897, lng: 72.87822, defaultAddress: "Bandra West, Mumbai, Maharashtra" },
  Delhi: { lat: 28.62248, lng: 77.21457, defaultAddress: "Connaught Place, New Delhi" },
  Hyderabad: { lat: 17.38923, lng: 78.48036, defaultAddress: "Banjara Hills, Hyderabad, Telangana" },
  Pune: { lat: 18.51159, lng: 73.87447, defaultAddress: "FC Road, Pune, Maharashtra" },
  Chennai: { lat: 13.06893, lng: 80.27467, defaultAddress: "T. Nagar, Chennai, Tamil Nadu" },
};

export const DATASET_CUISINES = [
  "South Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "North Indian",
  "Seafood",
] as const;

export const DIET_PREFERENCES = ["veg", "nonveg", "jain", "eggetarian"] as const;
export type DietPreference = (typeof DIET_PREFERENCES)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const LANGUAGE_PREFERENCES = ["en", "hi", "hinglish", "te", "tenglish"] as const;
export type LanguagePreference = (typeof LANGUAGE_PREFERENCES)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const CANCELLABLE_ORDER_STATUSES: readonly OrderStatus[] = ["PLACED", "ACCEPTED"];

export const DEFAULT_CONFIRMATION_TTL_SECONDS = 300;
export const DEFAULT_HIGH_VALUE_THRESHOLD_PAISE = 200000;
export const DEFAULT_DELIVERY_SPEED_KMPH = 25;
export const DEFAULT_DELIVERY_FEE_PAISE = 3000;
export const DEFAULT_TAX_RATE_PERCENT = 5;

export const ALLERGEN_CODES = [
  "peanut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "tree_nut",
  "shellfish",
  "fish",
  "sesame",
] as const;
export type CanonicalAllergen = (typeof ALLERGEN_CODES)[number];

export const ALLERGEN_LABELS: Record<CanonicalAllergen, string> = {
  peanut: "Peanut",
  dairy: "Dairy",
  gluten: "Gluten",
  soy: "Soy",
  egg: "Egg",
  tree_nut: "Tree Nut",
  shellfish: "Shellfish",
  fish: "Fish",
  sesame: "Sesame",
};

export const MANDATORY_MCP_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export function resolveCity(input: string): DatasetCity | null {
  const normalized = input.trim().toLowerCase();
  const aliasMap: Record<string, DatasetCity> = {
    bengaluru: "Bengaluru",
    bangalore: "Bengaluru",
    mumbai: "Mumbai",
    bombay: "Mumbai",
    delhi: "Delhi",
    "new delhi": "Delhi",
    hyderabad: "Hyderabad",
    pune: "Pune",
    chennai: "Chennai",
    madras: "Chennai",
  };
  return aliasMap[normalized] ?? null;
}
