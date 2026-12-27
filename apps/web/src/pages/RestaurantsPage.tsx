import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, MapPin, Search, SlidersHorizontal, Star } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { FoodImage } from "../components/FoodImage";
import { Layout } from "../components/Layout";
import { apiRequest } from "../lib/api";
import { CITIES, CUISINE_LIST } from "../lib/food-images";
import { useAppStore } from "../lib/store";

interface RestaurantResult {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  open_hours: string;
  is_open_now: boolean;
  distance_km: number;
  eta_minutes: number;
  min_dish_price: number | null;
  matched_dish_count: number;
}

export function RestaurantsPage() {
  const user = useAppStore((state) => state.user);
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("query") ?? "");
  const [city, setCity] = useState(searchParams.get("city") ?? user?.profile.city ?? "Bengaluru");
  const [cuisine, setCuisine] = useState(searchParams.get("cuisine") ?? "");
  const [maxPrice, setMaxPrice] = useState(searchParams.get("max_price") ?? "");
  const [maxEta, setMaxEta] = useState(searchParams.get("max_eta_minutes") ?? "");
  const [spiceLevel, setSpiceLevel] = useState(searchParams.get("spice_level") ?? "");
  const [minRating, setMinRating] = useState(searchParams.get("min_rating") ?? "");
  const [sortBy, setSortBy] = useState("rating");

  const params = new URLSearchParams();
  if (query.trim()) params.set("query", query.trim());
  if (city) params.set("city", city);
  if (cuisine) params.set("cuisine", cuisine);
  if (maxPrice) params.set("max_price", maxPrice);
  if (maxEta) params.set("max_eta_minutes", maxEta);
  if (spiceLevel) params.set("spice_level", spiceLevel);
  if (minRating) params.set("min_rating", minRating);
  params.set("sort_by", sortBy);
  params.set("limit", "40");

  const { data, isLoading, error } = useQuery({
    queryKey: ["restaurants", params.toString()],
    queryFn: () =>
      apiRequest<{
        total: number;
        effective_diet: string;
        excluded_allergens: string[];
        restaurants: RestaurantResult[];
      }>(`/api/restaurants?${params.toString()}`),
  });

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchParams(params);
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Restaurants in {city}</h1>
            <p className="text-sm text-muted">
              {data ? `${data.total} safe match${data.total === 1 ? "" : "es"}` : "Searching..."}
              {data?.effective_diet ? ` · Diet: ${data.effective_diet}` : ""}
              {data?.excluded_allergens?.length ? ` · No ${data.excluded_allergens.join(", ")}` : ""}
            </p>
          </div>
        </div>

        <form onSubmit={applySearch} className="surface-card grid gap-3 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 sm:col-span-2">
            <Search className="h-4 w-4 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dish or restaurant..."
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
          >
            {CITIES.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
          >
            <option value="">All cuisines</option>
            {CUISINE_LIST.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <input
            type="number"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max dish price (₹)"
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
          />
          <input
            type="number"
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA (mins)"
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
          />
          <select
            value={spiceLevel}
            onChange={(e) => setSpiceLevel(e.target.value)}
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
          >
            <option value="">Any spice</option>
            <option value="2">Medium+ (2+)</option>
            <option value="4">Spicy (4+)</option>
          </select>
          <div className="flex gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="flex-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
            >
              <option value="rating">Sort: Rating</option>
              <option value="delivery_time">Sort: Fastest</option>
              <option value="price">Sort: Price</option>
              <option value="distance">Sort: Nearest</option>
            </select>
            <input
              type="number"
              step="0.1"
              min="0"
              max="5"
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              placeholder="4.0+"
              className="w-20 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-2 py-2 text-sm outline-none"
            />
          </div>
        </form>

        {error && (
          <div className="rounded-2xl bg-red-500/10 p-4 text-sm text-red-600">
            Could not load restaurants. Please try again.
          </div>
        )}

        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-64 animate-pulse rounded-2xl bg-[var(--surface-elevated)]" />
            ))}
          </div>
        ) : data && data.restaurants.length === 0 ? (
          <div className="surface-card rounded-3xl p-12 text-center">
            <SlidersHorizontal className="mx-auto h-8 w-8 text-muted" />
            <p className="mt-3 text-base font-bold">No restaurants match all filters</p>
            <p className="mt-1 text-sm text-muted">
              Try increasing max price or delivery time. Dietary and allergen protections always remain active.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.restaurants ?? []).map((rest) => (
              <Link
                key={rest.id}
                to={`/restaurants/${rest.id}/menu`}
                className="surface-card group overflow-hidden rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="relative h-40 overflow-hidden">
                  <FoodImage
                    lookupKey={rest.cuisine}
                    alt={rest.name}
                    className="h-full w-full transition duration-300 group-hover:scale-105"
                  />
                  {!rest.is_open_now && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                      <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-white">
                        Closed · {rest.open_hours}
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-bold">{rest.name}</h2>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#15803D] px-2 py-0.5 text-xs font-bold text-white">
                      <Star className="h-3 w-3 fill-current" /> {rest.rating}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">{rest.cuisine} · {rest.matched_dish_count} safe dishes</p>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#FF6B35]" /> {rest.eta_minutes} mins
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {rest.distance_km} km
                    </span>
                    {rest.min_dish_price !== null && (
                      <span className="font-bold text-[var(--text-primary)]">From ₹{rest.min_dish_price}</span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
