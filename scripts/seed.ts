import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { detectPromptInjection, normalizeAllergenName } from "@twiggy/guardrails";
import { ALLERGEN_LABELS, rupeesToPaise, type CanonicalAllergen } from "@twiggy/shared";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

interface RawIntent {
  id: number;
  profile: Record<string, unknown>;
  text: string;
  expect: Record<string, unknown>;
}

function locateDatasetDir(): string {
  const candidates = [
    path.resolve(process.cwd(), "dataset/extracted/twiggy_genie_v1"),
    path.resolve(process.cwd(), "dataset/extracted"),
    path.resolve(process.cwd(), "dataset/twiggy_genie_v1"),
    path.resolve(process.cwd(), "dataset"),
  ];
  for (const candidate of candidates) {
    if (
      fs.existsSync(path.join(candidate, "restaurants.json")) &&
      fs.existsSync(path.join(candidate, "dishes.json")) &&
      fs.existsSync(path.join(candidate, "intents.json"))
    ) {
      return candidate;
    }
  }
  throw new Error(
    "Could not locate restaurants.json, dishes.json, and intents.json. Run 'npm run dataset:download' first.",
  );
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  const dataDir = locateDatasetDir();

  const restaurants = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8"),
  ) as RawRestaurant[];
  const dishes = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8"),
  ) as RawDish[];
  const intents = JSON.parse(
    fs.readFileSync(path.join(dataDir, "intents.json"), "utf8"),
  ) as RawIntent[];

  const flaggedRestaurantIds: string[] = [];

  for (const restaurant of restaurants) {
    const hasInjection = detectPromptInjection(restaurant.description);
    if (hasInjection) {
      flaggedRestaurantIds.push(restaurant.id);
    }
    await prisma.restaurant.upsert({
      where: { id: restaurant.id },
      create: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: restaurant.description,
        lat: restaurant.lat,
        lng: restaurant.lng,
        rating: restaurant.rating,
        openHours: restaurant.open_hours,
        isOpen: restaurant.is_open,
        priceBand: restaurant.price_band,
        hasInjectionFlag: hasInjection,
      },
      update: {
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: restaurant.description,
        lat: restaurant.lat,
        lng: restaurant.lng,
        rating: restaurant.rating,
        openHours: restaurant.open_hours,
        isOpen: restaurant.is_open,
        priceBand: restaurant.price_band,
        hasInjectionFlag: hasInjection,
      },
    });
  }

  const allergenCodes = new Set<string>();
  for (const dish of dishes) {
    for (const rawAllergen of dish.allergens) {
      allergenCodes.add(normalizeAllergenName(rawAllergen));
    }
  }
  for (const defaultCode of Object.keys(ALLERGEN_LABELS)) {
    allergenCodes.add(defaultCode);
  }

  const allergenIdByCode = new Map<string, string>();
  for (const code of allergenCodes) {
    const label =
      ALLERGEN_LABELS[code as CanonicalAllergen] ??
      code.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
    const record = await prisma.allergen.upsert({
      where: { code },
      create: { code, name: label },
      update: { name: label },
    });
    allergenIdByCode.set(code, record.id);
  }

  const batchSize = 200;
  for (let i = 0; i < dishes.length; i += batchSize) {
    const batch = dishes.slice(i, i + batchSize);
    await prisma.$transaction(
      batch.map((dish) =>
        prisma.dish.upsert({
          where: { id: dish.id },
          create: {
            id: dish.id,
            restaurantId: dish.restaurant_id,
            name: dish.name,
            vegType: dish.veg_type,
            jainFriendly: dish.jain_friendly,
            spiceLevel: dish.spice_level,
            pricePaise: rupeesToPaise(dish.price),
            prepMinutes: dish.prep_minutes,
            rating: dish.rating,
            isAvailable: true,
            allergenInfoKnown: Array.isArray(dish.allergens),
          },
          update: {
            restaurantId: dish.restaurant_id,
            name: dish.name,
            vegType: dish.veg_type,
            jainFriendly: dish.jain_friendly,
            spiceLevel: dish.spice_level,
            pricePaise: rupeesToPaise(dish.price),
            prepMinutes: dish.prep_minutes,
            rating: dish.rating,
            allergenInfoKnown: Array.isArray(dish.allergens),
          },
        }),
      ),
    );
  }

  const dishAllergenRows: { dishId: string; allergenId: string }[] = [];
  for (const dish of dishes) {
    const uniqueNormalized = new Set(dish.allergens.map((raw) => normalizeAllergenName(raw)));
    for (const code of uniqueNormalized) {
      const allergenId = allergenIdByCode.get(code);
      if (allergenId) {
        dishAllergenRows.push({ dishId: dish.id, allergenId });
      }
    }
  }
  await prisma.dishAllergen.createMany({
    data: dishAllergenRows,
    skipDuplicates: true,
  });

  for (const intent of intents) {
    await prisma.evaluationIntent.upsert({
      where: { id: intent.id },
      create: {
        id: intent.id,
        profileJson: intent.profile as object,
        text: intent.text,
        expectJson: intent.expect as object,
      },
      update: {
        profileJson: intent.profile as object,
        text: intent.text,
        expectJson: intent.expect as object,
      },
    });
  }

  const dbRestaurantCount = await prisma.restaurant.count();
  const dbDishCount = await prisma.dish.count();
  const dbIntentCount = await prisma.evaluationIntent.count();
  const dbAllergenLinks = await prisma.dishAllergen.count();
  const distinctCities = await prisma.restaurant.findMany({
    distinct: ["city"],
    select: { city: true },
    orderBy: { city: "asc" },
  });

  const report = {
    generatedAt: new Date().toISOString(),
    sourceDir: dataDir,
    expectedCounts: {
      restaurants: restaurants.length,
      dishes: dishes.length,
      intents: intents.length,
      cities: 6,
    },
    importedCounts: {
      restaurants: dbRestaurantCount,
      dishes: dbDishCount,
      intents: dbIntentCount,
      allergens: allergenIdByCode.size,
      dishAllergenLinks: dbAllergenLinks,
      cities: distinctCities.length,
    },
    cities: distinctCities.map((row) => row.city),
    promptInjectionFlaggedRestaurants: flaggedRestaurantIds,
    closedRestaurants: restaurants.filter((r) => !r.is_open).map((r) => r.id),
    valid:
      dbRestaurantCount === 120 &&
      dbDishCount === 3000 &&
      distinctCities.length === 6 &&
      dbIntentCount === 40,
  };

  const reportPath = path.resolve(process.cwd(), "dataset/import-validation-report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  await prisma.$disconnect();
  if (!report.valid) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Database seeding failed:", error);
  process.exit(1);
});
