const CUISINE_IMAGES: Record<string, string> = {
  "South Indian": "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80",
  Biryani: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
  "North Indian": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80",
  Chinese: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80",
  "Street Food": "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80",
  Healthy: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80",
  Desserts: "https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=800&q=80",
  Seafood: "https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=800&q=80",
};

export function getFoodImage(key: string): string {
  const lower = key.toLowerCase();
  if (lower.includes("biryani")) return CUISINE_IMAGES.Biryani;
  if (lower.includes("dosa") || lower.includes("idli") || lower.includes("south")) {
    return CUISINE_IMAGES["South Indian"];
  }
  if (lower.includes("brownie") || lower.includes("jamun") || lower.includes("custard") || lower.includes("dessert") || lower.includes("sweet")) {
    return CUISINE_IMAGES.Desserts;
  }
  if (lower.includes("noodle") || lower.includes("fried rice") || lower.includes("chilli") || lower.includes("chinese") || lower.includes("manchurian")) {
    return CUISINE_IMAGES.Chinese;
  }
  if (lower.includes("prawn") || lower.includes("fish") || lower.includes("crab") || lower.includes("seafood")) {
    return CUISINE_IMAGES.Seafood;
  }
  if (lower.includes("salad") || lower.includes("bowl") || lower.includes("healthy")) {
    return CUISINE_IMAGES.Healthy;
  }
  if (lower.includes("chaat") || lower.includes("puri") || lower.includes("dabeli") || lower.includes("roll") || lower.includes("street")) {
    return CUISINE_IMAGES["Street Food"];
  }
  return CUISINE_IMAGES[key] ?? CUISINE_IMAGES["North Indian"];
}

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];

export const CUISINE_LIST = [
  "Biryani",
  "South Indian",
  "North Indian",
  "Chinese",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

export const ALLERGEN_OPTIONS = [
  { code: "peanut", label: "Peanut" },
  { code: "dairy", label: "Dairy" },
  { code: "gluten", label: "Gluten" },
  { code: "soy", label: "Soy" },
  { code: "egg", label: "Egg" },
  { code: "tree_nut", label: "Tree Nut" },
  { code: "shellfish", label: "Shellfish" },
  { code: "fish", label: "Fish" },
  { code: "sesame", label: "Sesame" },
];
