import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import type { CartApiResponse } from "../components/CartPanel";
import { DietBadge, SpiceIndicator } from "../components/DietBadge";
import { FoodImage } from "../components/FoodImage";
import { Layout } from "../components/Layout";
import { apiRequest } from "../lib/api";
import { CUISINE_LIST } from "../lib/food-images";
import { useAppStore } from "../lib/store";

interface DishItem {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  price: number;
  eta_minutes: number;
  rating: number;
}

interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  eta_minutes: number;
  is_open_now: boolean;
  min_dish_price: number | null;
}

export function HomeDashboardPage() {
  const { user, setCartCount, pushToast } = useAppStore();
  const [searchQuery, setSearchQuery] = useState("");
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const recsQuery = useQuery({
    queryKey: ["recommendations"],
    queryFn: () =>
      apiRequest<{
        mealSlot: string;
        headline: string;
        dishes: DishItem[];
        restaurants: RestaurantCard[];
      }>("/api/recommendations"),
  });

  const usualQuery = useQuery({
    queryKey: ["usual-orders"],
    queryFn: () =>
      apiRequest<{
        usual: {
          dish_id: string;
          dish_name: string;
          restaurant_id: string;
          restaurant_name: string;
          count: number;
        }[];
      }>("/api/orders/usual"),
  });

  const fastQuery = useQuery({
    queryKey: ["fast-dishes"],
    queryFn: () =>
      apiRequest<{ dishes: DishItem[] }>("/api/dishes/search?max_eta_minutes=25&sort_by=delivery_time&limit=6"),
  });

  const addMutation = useMutation({
    mutationFn: (dishId: string) =>
      apiRequest<CartApiResponse>("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity: 1, operation: "add" }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["cart"], data);
      setCartCount(data.item_count);
      pushToast("Added to your cart!", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/restaurants?query=${encodeURIComponent(searchQuery.trim())}`);
  };

  return (
    <Layout>
      <div className="space-y-8">
        <section className="surface-card flex flex-col justify-between gap-6 rounded-3xl p-6 sm:p-8 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6B35]">
              <MapPin className="h-3.5 w-3.5" />
              {user?.profile.deliveryAddress}
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              {recsQuery.data?.headline ?? `What sounds good today, ${user?.fullName.split(" ")[0]}?`}
            </h1>
            <p className="mt-1.5 text-sm text-muted">
              Filtered safely for <strong className="text-[#15803D] uppercase">{user?.profile.diet}</strong>
              {user?.profile.allergens.length
                ? ` · Excluding ${user.profile.allergens.join(", ")}`
                : " · No saved allergen exclusions"}
            </p>
            <form onSubmit={handleSearch} className="mt-5 flex items-center gap-2">
              <div className="flex flex-1 items-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5">
                <Search className="h-4 w-4 text-muted" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search biryani, dosa, paneer, desserts..."
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-[#FF6B35] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#E85A26]"
              >
                Search
              </button>
            </form>
          </div>
          <Link
            to="/chat"
            className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-[#FF6B35] to-[#E85A26] p-5 text-white shadow-md transition hover:scale-[1.02] lg:w-72"
          >
            <Sparkles className="h-9 w-9 shrink-0" />
            <div>
              <p className="text-sm font-extrabold">Ask Twiggy Genie</p>
              <p className="mt-0.5 text-xs text-white/85">
                “Spicy veg under ₹300 in 25 mins, no peanuts”
              </p>
            </div>
          </Link>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-extrabold tracking-tight">Explore cuisines</h2>
          <div className="flex gap-2.5 overflow-x-auto pb-2">
            {CUISINE_LIST.map((cuisine) => (
              <Link
                key={cuisine}
                to={`/restaurants?cuisine=${encodeURIComponent(cuisine)}`}
                className="surface-card shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition hover:border-[#FF6B35] hover:text-[#FF6B35]"
              >
                {cuisine}
              </Link>
            ))}
          </div>
        </section>

        {usualQuery.data && usualQuery.data.usual.length > 0 && (
          <section>
            <div className="mb-3 flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-[#FF6B35]" />
              <h2 className="text-lg font-extrabold tracking-tight">Quick reorder</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {usualQuery.data.usual.slice(0, 3).map((item) => (
                <div key={item.dish_id} className="surface-card flex items-center justify-between gap-3 rounded-2xl p-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{item.dish_name}</p>
                    <p className="truncate text-xs text-muted">{item.restaurant_name} · Ordered {item.count}x</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addMutation.mutate(item.dish_id)}
                    className="shrink-0 rounded-xl bg-[#FF6B35]/12 px-3 py-1.5 text-xs font-bold text-[#FF6B35] hover:bg-[#FF6B35] hover:text-white"
                  >
                    Add
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-extrabold tracking-tight">Recommended for you</h2>
            <Link to="/restaurants" className="text-sm font-semibold text-[#FF6B35] hover:underline">
              See all restaurants
            </Link>
          </div>
          {recsQuery.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-60 animate-pulse rounded-2xl bg-[var(--surface-elevated)]" />
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {(recsQuery.data?.dishes ?? []).slice(0, 8).map((dish) => (
                <div key={dish.id} className="surface-card flex flex-col overflow-hidden rounded-2xl">
                  <FoodImage lookupKey={dish.name} alt={dish.name} className="h-32 w-full" />
                  <div className="flex flex-1 flex-col p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <DietBadge vegType={dish.veg_type} jainFriendly={dish.jain_friendly} />
                      <SpiceIndicator level={dish.spice_level} />
                    </div>
                    <h3 className="mt-2 truncate text-sm font-bold">{dish.name}</h3>
                    <Link
                      to={`/restaurants/${dish.restaurant_id}`}
                      className="truncate text-xs text-muted hover:text-[#FF6B35]"
                    >
                      {dish.restaurant_name}
                    </Link>
                    <div className="mt-auto flex items-center justify-between pt-3">
                      <div>
                        <p className="text-sm font-extrabold">₹{dish.price}</p>
                        <p className="text-[11px] text-muted">{dish.eta_minutes} mins</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addMutation.mutate(dish.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#FF6B35] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#E85A26]"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-4 flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#15803D]" />
            <h2 className="text-lg font-extrabold tracking-tight">Fast delivery (under 25 mins)</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(fastQuery.data?.dishes ?? []).slice(0, 6).map((dish) => (
              <div key={dish.id} className="surface-card flex items-center gap-3 rounded-2xl p-3">
                <FoodImage lookupKey={dish.name} alt={dish.name} className="h-16 w-16 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{dish.name}</p>
                  <p className="truncate text-xs text-muted">{dish.restaurant_name}</p>
                  <div className="mt-1 flex items-center gap-3 text-xs">
                    <span className="font-bold">₹{dish.price}</span>
                    <span className="inline-flex items-center gap-1 text-[#15803D]">
                      <Clock className="h-3 w-3" /> {dish.eta_minutes}m
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-amber-500">
                      <Star className="h-3 w-3 fill-current" /> {dish.rating}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => addMutation.mutate(dish.id)}
                  className="rounded-xl bg-[#FF6B35]/12 p-2 text-[#FF6B35] hover:bg-[#FF6B35] hover:text-white"
                  aria-label="Add dish"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-4 text-lg font-extrabold tracking-tight">Nearby in {user?.profile.city}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(recsQuery.data?.restaurants ?? []).slice(0, 4).map((rest) => (
              <Link
                key={rest.id}
                to={`/restaurants/${rest.id}`}
                className="surface-card overflow-hidden rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <FoodImage lookupKey={rest.cuisine} alt={rest.name} className="h-32 w-full" />
                <div className="p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold">{rest.name}</p>
                    <span className="rounded-md bg-[#15803D] px-1.5 py-0.5 text-xs font-bold text-white">
                      {rest.rating}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">{rest.cuisine} · {rest.eta_minutes} mins</p>
                  <p className="mt-1 text-xs font-semibold text-[#FF6B35]">
                    {rest.is_open_now ? "Open now" : "Currently closed"}
                    {rest.min_dish_price !== null ? ` · From ₹${rest.min_dish_price}` : ""}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </Layout>
  );
}
