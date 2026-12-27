import type { PrismaClient } from "@twiggy/database";
import {
  checkDishAllergens,
  checkDishDiet,
  checkRestaurantAvailability,
  getCurrentIstMinutes,
  mergeAllergens,
  resolveEffectiveDiet,
  sanitizeExternalText,
  sanitizeRestaurantName,
} from "@twiggy/guardrails";
import {
  AppError,
  calculateDeliveryEtaMinutes,
  paiseToRupees,
  resolveCity,
  rupeesToPaise,
  type DietPreference,
} from "@twiggy/shared";
import { getAuthenticatedUserById } from "./auth-service.js";
import type { CommerceConfig } from "./config.js";

export interface DishView {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  price_paise: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  is_available: boolean;
  allergen_info_known: boolean;
}

export interface RestaurantSearchItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  is_open_now: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  min_dish_price: number | null;
  matched_dish_count: number;
  sample_dishes: DishView[];
}

export interface RestaurantDetailView {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  safe_description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  is_open_now: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  availability_reason?: string;
}

function mapDishWithAllergens(dish: {
  id: string;
  restaurantId: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  pricePaise: number;
  prepMinutes: number;
  rating: number;
  isAvailable: boolean;
  allergenInfoKnown: boolean;
  dishAllergens: { allergen: { code: string } }[];
}) {
  return {
    ...dish,
    allergens: dish.dishAllergens.map((entry) => entry.allergen.code).sort(),
  };
}

function dishMatchesFilters(
  dish: {
    name: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    pricePaise: number;
    prepMinutes: number;
    isAvailable: boolean;
    allergenInfoKnown: boolean;
    allergens: string[];
  },
  restaurantName: string,
  restaurantCuisine: string,
  etaMinutes: number,
  options: {
    query?: string;
    effectiveDiet: DietPreference;
    effectiveAllergens: string[];
    maxPricePaise?: number;
    minPricePaise?: number;
    maxEtaMinutes?: number;
    spiceLevel?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
  },
): boolean {
  if (!dish.isAvailable) {
    return false;
  }
  const dietResult = checkDishDiet(dish, options.effectiveDiet);
  if (!dietResult.allowed) {
    return false;
  }
  const allergenResult = checkDishAllergens(
    dish.allergens,
    dish.allergenInfoKnown,
    options.effectiveAllergens,
  );
  if (!allergenResult.safe) {
    return false;
  }
  if (options.maxPricePaise !== undefined && dish.pricePaise > options.maxPricePaise) {
    return false;
  }
  if (options.minPricePaise !== undefined && dish.pricePaise < options.minPricePaise) {
    return false;
  }
  if (options.maxEtaMinutes !== undefined && etaMinutes > options.maxEtaMinutes) {
    return false;
  }
  if (options.spiceLevel !== undefined && dish.spiceLevel < options.spiceLevel) {
    return false;
  }
  if (options.minSpiceLevel !== undefined && dish.spiceLevel < options.minSpiceLevel) {
    return false;
  }
  if (options.maxSpiceLevel !== undefined && dish.spiceLevel > options.maxSpiceLevel) {
    return false;
  }
  if (options.query) {
    const tokens = options.query
      .toLowerCase()
      .split(/\s+/)
      .map((part) => part.trim())
      .filter((part) => part.length > 1);
    if (tokens.length > 0) {
      const haystack = `${dish.name} ${restaurantName} ${restaurantCuisine}`.toLowerCase();
      const allTokensMatch = tokens.every((token) => haystack.includes(token));
      if (!allTokensMatch) {
        return false;
      }
    }
  }
  return true;
}

export async function searchRestaurants(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  input: {
    query?: string;
    city?: string;
    cuisine?: string;
    diet?: DietPreference;
    max_price?: number;
    min_price?: number;
    min_rating?: number;
    max_eta_minutes?: number;
    spice_level?: number;
    min_spice_level?: number;
    max_spice_level?: number;
    exclude_allergens?: string[];
    open_only?: boolean;
    sort_by?: "rating" | "price" | "delivery_time" | "distance" | "relevance";
    limit?: number;
    offset?: number;
  },
): Promise<{
  city: string;
  effective_diet: DietPreference;
  excluded_allergens: string[];
  total: number;
  restaurants: RestaurantSearchItem[];
}> {
  const user = await getAuthenticatedUserById(prisma, userId);
  const requestedCity = input.city ? resolveCity(input.city) : resolveCity(user.profile.city);
  const targetCity = requestedCity ?? user.profile.city;
  const effectiveDiet = resolveEffectiveDiet(user.profile.diet, input.diet);
  const effectiveAllergens = mergeAllergens(user.profile.allergens, input.exclude_allergens);
  const maxPricePaise = input.max_price !== undefined ? rupeesToPaise(input.max_price) : undefined;
  const minPricePaise = input.min_price !== undefined ? rupeesToPaise(input.min_price) : undefined;

  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: targetCity,
      ...(input.cuisine
        ? { cuisine: { equals: input.cuisine, mode: "insensitive" } }
        : {}),
      ...(input.min_rating !== undefined ? { rating: { gte: input.min_rating } } : {}),
    },
    include: {
      dishes: {
        include: {
          dishAllergens: {
            include: { allergen: true },
          },
        },
      },
    },
  });

  const openOnly = input.open_only ?? false;
  const items: RestaurantSearchItem[] = [];

  for (const restaurant of restaurants) {
    const availability = checkRestaurantAvailability(restaurant.isOpen, restaurant.openHours, {
      enforceHours: config.enforceOpenHours,
    });
    if (openOnly && !availability.open) {
      continue;
    }

    const mappedDishes = restaurant.dishes.map(mapDishWithAllergens);
    const matchingDishes: DishView[] = [];
    let bestDistanceKm = 0;

    for (const dish of mappedDishes) {
      const eta = calculateDeliveryEtaMinutes(
        dish.prepMinutes,
        restaurant.lat,
        restaurant.lng,
        user.profile.lat,
        user.profile.lng,
        config.deliverySpeedKmph,
      );
      bestDistanceKm = eta.distanceKm;
      const matches = dishMatchesFilters(
        dish,
        restaurant.name,
        restaurant.cuisine,
        eta.etaMinutes,
        {
          query: input.query,
          effectiveDiet,
          effectiveAllergens,
          maxPricePaise,
          minPricePaise,
          maxEtaMinutes: input.max_eta_minutes,
          spiceLevel: input.spice_level,
          minSpiceLevel: input.min_spice_level,
          maxSpiceLevel: input.max_spice_level,
        },
      );
      if (matches) {
        matchingDishes.push({
          id: dish.id,
          restaurant_id: restaurant.id,
          restaurant_name: sanitizeRestaurantName(restaurant.name),
          name: dish.name,
          veg_type: dish.vegType,
          jain_friendly: dish.jainFriendly,
          spice_level: dish.spiceLevel,
          allergens: dish.allergens,
          price: paiseToRupees(dish.pricePaise),
          price_paise: dish.pricePaise,
          prep_minutes: dish.prepMinutes,
          eta_minutes: eta.etaMinutes,
          rating: dish.rating,
          is_available: dish.isAvailable,
          allergen_info_known: dish.allergenInfoKnown,
        });
      }
    }

    if (matchingDishes.length === 0) {
      continue;
    }

    matchingDishes.sort((a, b) => b.rating - a.rating || a.price_paise - b.price_paise);
    const minDishPricePaise = Math.min(...matchingDishes.map((d) => d.price_paise));
    const minEtaMinutes = Math.min(...matchingDishes.map((d) => d.eta_minutes));

    items.push({
      id: restaurant.id,
      name: sanitizeRestaurantName(restaurant.name),
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      is_open_now: availability.open,
      price_band: restaurant.priceBand,
      distance_km: bestDistanceKm,
      eta_minutes: minEtaMinutes,
      min_dish_price: paiseToRupees(minDishPricePaise),
      matched_dish_count: matchingDishes.length,
      sample_dishes: matchingDishes.slice(0, 4),
    });
  }

  const sortBy = input.sort_by ?? "relevance";
  items.sort((a, b) => {
    if (a.is_open_now !== b.is_open_now) {
      return a.is_open_now ? -1 : 1;
    }
    if (sortBy === "price") {
      return (a.min_dish_price ?? 0) - (b.min_dish_price ?? 0);
    }
    if (sortBy === "delivery_time") {
      return a.eta_minutes - b.eta_minutes;
    }
    if (sortBy === "distance") {
      return a.distance_km - b.distance_km;
    }
    if (sortBy === "rating") {
      return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
    }
    return b.matched_dish_count - a.matched_dish_count || b.rating - a.rating;
  });

  const offset = input.offset ?? 0;
  const limit = input.limit ?? 15;
  return {
    city: targetCity,
    effective_diet: effectiveDiet,
    excluded_allergens: effectiveAllergens,
    total: items.length,
    restaurants: items.slice(offset, offset + limit),
  };
}

export async function getRestaurantById(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  restaurantId: string,
): Promise<RestaurantDetailView> {
  const user = await getAuthenticatedUserById(prisma, userId);
  const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
  if (!restaurant) {
    throw new AppError("RESTAURANT_NOT_FOUND", `Restaurant '${restaurantId}' not found.`, 404);
  }
  const availability = checkRestaurantAvailability(restaurant.isOpen, restaurant.openHours, {
    enforceHours: config.enforceOpenHours,
  });
  const eta = calculateDeliveryEtaMinutes(
    15,
    restaurant.lat,
    restaurant.lng,
    user.profile.lat,
    user.profile.lng,
    config.deliverySpeedKmph,
  );
  return {
    id: restaurant.id,
    name: sanitizeRestaurantName(restaurant.name),
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    safe_description: sanitizeExternalText(restaurant.description),
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    open_hours: restaurant.openHours,
    is_open: restaurant.isOpen,
    is_open_now: availability.open,
    price_band: restaurant.priceBand,
    distance_km: eta.distanceKm,
    eta_minutes: eta.etaMinutes,
    availability_reason: availability.reason,
  };
}

export async function getRestaurantMenu(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  input: {
    restaurant_id: string;
    query?: string;
    diet?: DietPreference;
    max_price?: number;
    min_price?: number;
    spice_level?: number;
    min_spice_level?: number;
    max_spice_level?: number;
    exclude_allergens?: string[];
    max_eta_minutes?: number;
    sort_by?: "rating" | "price" | "delivery_time" | "relevance";
  },
): Promise<{
  restaurant: Omit<RestaurantDetailView, "safe_description">;
  effective_diet: DietPreference;
  excluded_allergens: string[];
  dishes: DishView[];
  filtered_out_count: number;
}> {
  const user = await getAuthenticatedUserById(prisma, userId);
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: input.restaurant_id },
    include: {
      dishes: {
        include: {
          dishAllergens: {
            include: { allergen: true },
          },
        },
      },
    },
  });
  if (!restaurant) {
    throw new AppError("RESTAURANT_NOT_FOUND", `Restaurant '${input.restaurant_id}' not found.`, 404);
  }

  const effectiveDiet = resolveEffectiveDiet(user.profile.diet, input.diet);
  const effectiveAllergens = mergeAllergens(user.profile.allergens, input.exclude_allergens);
  const maxPricePaise = input.max_price !== undefined ? rupeesToPaise(input.max_price) : undefined;
  const minPricePaise = input.min_price !== undefined ? rupeesToPaise(input.min_price) : undefined;
  const availability = checkRestaurantAvailability(restaurant.isOpen, restaurant.openHours, {
    enforceHours: config.enforceOpenHours,
  });

  const baseEta = calculateDeliveryEtaMinutes(
    15,
    restaurant.lat,
    restaurant.lng,
    user.profile.lat,
    user.profile.lng,
    config.deliverySpeedKmph,
  );

  const dishes: DishView[] = [];
  for (const rawDish of restaurant.dishes) {
    const dish = mapDishWithAllergens(rawDish);
    const eta = calculateDeliveryEtaMinutes(
      dish.prepMinutes,
      restaurant.lat,
      restaurant.lng,
      user.profile.lat,
      user.profile.lng,
      config.deliverySpeedKmph,
    );
    const matches = dishMatchesFilters(dish, restaurant.name, restaurant.cuisine, eta.etaMinutes, {
      query: input.query,
      effectiveDiet,
      effectiveAllergens,
      maxPricePaise,
      minPricePaise,
      maxEtaMinutes: input.max_eta_minutes,
      spiceLevel: input.spice_level,
      minSpiceLevel: input.min_spice_level,
      maxSpiceLevel: input.max_spice_level,
    });
    if (matches) {
      dishes.push({
        id: dish.id,
        restaurant_id: restaurant.id,
        restaurant_name: sanitizeRestaurantName(restaurant.name),
        name: dish.name,
        veg_type: dish.vegType,
        jain_friendly: dish.jainFriendly,
        spice_level: dish.spiceLevel,
        allergens: dish.allergens,
        price: paiseToRupees(dish.pricePaise),
        price_paise: dish.pricePaise,
        prep_minutes: dish.prepMinutes,
        eta_minutes: eta.etaMinutes,
        rating: dish.rating,
        is_available: dish.isAvailable,
        allergen_info_known: dish.allergenInfoKnown,
      });
    }
  }

  const sortBy = input.sort_by ?? "rating";
  dishes.sort((a, b) => {
    if (sortBy === "price") {
      return a.price_paise - b.price_paise;
    }
    if (sortBy === "delivery_time") {
      return a.eta_minutes - b.eta_minutes;
    }
    return b.rating - a.rating || a.price_paise - b.price_paise;
  });

  return {
    restaurant: {
      id: restaurant.id,
      name: sanitizeRestaurantName(restaurant.name),
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      lat: restaurant.lat,
      lng: restaurant.lng,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      is_open_now: availability.open,
      price_band: restaurant.priceBand,
      distance_km: baseEta.distanceKm,
      eta_minutes: baseEta.etaMinutes,
      availability_reason: availability.reason,
    },
    effective_diet: effectiveDiet,
    excluded_allergens: effectiveAllergens,
    dishes,
    filtered_out_count: restaurant.dishes.length - dishes.length,
  };
}

export async function searchDishes(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
  input: {
    query?: string;
    city?: string;
    cuisine?: string;
    diet?: DietPreference;
    max_price?: number;
    min_price?: number;
    max_eta_minutes?: number;
    spice_level?: number;
    exclude_allergens?: string[];
    sort_by?: "rating" | "price" | "delivery_time";
    limit?: number;
  },
): Promise<{ dishes: DishView[]; total: number }> {
  const result = await searchRestaurants(prisma, config, userId, {
    ...input,
    open_only: false,
    limit: 50,
  });
  const flat: DishView[] = [];
  for (const restaurant of result.restaurants) {
    for (const dish of restaurant.sample_dishes) {
      flat.push(dish);
    }
  }
  const sortBy = input.sort_by ?? "rating";
  flat.sort((a, b) => {
    if (sortBy === "price") {
      return a.price_paise - b.price_paise;
    }
    if (sortBy === "delivery_time") {
      return a.eta_minutes - b.eta_minutes;
    }
    return b.rating - a.rating;
  });
  return {
    total: flat.length,
    dishes: flat.slice(0, input.limit ?? 24),
  };
}

export async function getSmartRecommendations(
  prisma: PrismaClient,
  config: CommerceConfig,
  userId: string,
): Promise<{
  mealSlot: string;
  headline: string;
  dishes: DishView[];
  restaurants: RestaurantSearchItem[];
}> {
  const minutes = getCurrentIstMinutes();
  let mealSlot = "dinner";
  let headline = "Comforting dinner picks near you";
  let preferredCuisines: string[] = [];

  if (minutes >= 360 && minutes < 660) {
    mealSlot = "breakfast";
    headline = "Fresh breakfast favourites to start your day";
    preferredCuisines = ["South Indian", "Healthy", "Street Food"];
  } else if (minutes >= 660 && minutes < 960) {
    mealSlot = "lunch";
    headline = "Fast, filling lunch ideas in your city";
    preferredCuisines = ["North Indian", "Biryani", "South Indian", "Healthy"];
  } else if (minutes >= 960 && minutes < 1140) {
    mealSlot = "evening";
    headline = "Evening snacks and chai-time bites";
    preferredCuisines = ["Street Food", "Chinese", "Desserts"];
  } else if (minutes >= 1140 && minutes < 1380) {
    mealSlot = "dinner";
    headline = "Top-rated dinner picks ready to deliver";
    preferredCuisines = ["Biryani", "North Indian", "Chinese", "Seafood"];
  } else {
    mealSlot = "late_night";
    headline = "Late-night cravings open right now";
    preferredCuisines = ["Biryani", "Chinese", "Desserts"];
  }

  const user = await getAuthenticatedUserById(prisma, userId);
  const maxPrice = user.profile.defaultBudgetPaise
    ? paiseToRupees(user.profile.defaultBudgetPaise)
    : undefined;
  const searchResult = await searchRestaurants(prisma, config, userId, {
    max_price: maxPrice,
    sort_by: "rating",
    limit: 20,
  });

  const boosted = [...searchResult.restaurants].sort((a, b) => {
    const aPreferred = preferredCuisines.includes(a.cuisine) || user.profile.preferredCuisines.includes(a.cuisine) ? 1 : 0;
    const bPreferred = preferredCuisines.includes(b.cuisine) || user.profile.preferredCuisines.includes(b.cuisine) ? 1 : 0;
    return bPreferred - aPreferred || b.rating - a.rating;
  });

  const dishes = boosted.flatMap((restaurant) => restaurant.sample_dishes.slice(0, 2)).slice(0, 12);
  return {
    mealSlot,
    headline,
    dishes,
    restaurants: boosted.slice(0, 8),
  };
}
