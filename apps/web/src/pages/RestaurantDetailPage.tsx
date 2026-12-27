import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Clock, MapPin, Plus, Search, Star } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import type { CartApiResponse } from "../components/CartPanel";
import { DietBadge, SpiceIndicator } from "../components/DietBadge";
import { FoodImage } from "../components/FoodImage";
import { Layout } from "../components/Layout";
import { apiRequest } from "../lib/api";
import { useAppStore } from "../lib/store";

interface MenuResponse {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
    is_open_now: boolean;
    distance_km: number;
    eta_minutes: number;
    availability_reason?: string;
  };
  effective_diet: string;
  excluded_allergens: string[];
  filtered_out_count: number;
  dishes: {
    id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    prep_minutes: number;
    eta_minutes: number;
    rating: number;
  }[];
}

export function RestaurantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [dishQuery, setDishQuery] = useState("");
  const queryClient = useQueryClient();
  const { setCartCount, pushToast } = useAppStore();

  const detailQuery = useQuery({
    queryKey: ["restaurant", id],
    queryFn: () =>
      apiRequest<{ restaurant: { safe_description: string } }>(`/api/restaurants/${id}`),
    enabled: Boolean(id),
  });

  const menuQuery = useQuery({
    queryKey: ["restaurant-menu", id, dishQuery],
    queryFn: () =>
      apiRequest<MenuResponse>(
        `/api/restaurants/${id}/menu${dishQuery.trim() ? `?query=${encodeURIComponent(dishQuery.trim())}` : ""}`,
      ),
    enabled: Boolean(id),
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
      pushToast("Added to cart!", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const restaurant = menuQuery.data?.restaurant;

  return (
    <Layout>
      <div className="space-y-6">
        <Link to="/restaurants" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-[#FF6B35]">
          <ArrowLeft className="h-4 w-4" /> Back to restaurants
        </Link>

        {menuQuery.isLoading ? (
          <div className="h-48 animate-pulse rounded-3xl bg-[var(--surface-elevated)]" />
        ) : restaurant ? (
          <>
            <div className="surface-card overflow-hidden rounded-3xl">
              <div className="grid md:grid-cols-3">
                <FoodImage lookupKey={restaurant.cuisine} alt={restaurant.name} className="h-52 w-full md:h-full" />
                <div className="p-6 md:col-span-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#FF6B35]">
                        {restaurant.cuisine} · {restaurant.id}
                      </span>
                      <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
                        {restaurant.name}
                      </h1>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#15803D] px-3 py-1 text-sm font-bold text-white">
                      <Star className="h-4 w-4 fill-current" /> {restaurant.rating}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted">
                    {detailQuery.data?.restaurant.safe_description || `${restaurant.cuisine} favourites in ${restaurant.city}.`}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-4 text-xs font-medium text-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#FF6B35]" /> {restaurant.eta_minutes} mins ETA
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {restaurant.distance_km} km · {restaurant.city}
                    </span>
                    <span>Hours: {restaurant.open_hours} IST</span>
                  </div>
                  {!restaurant.is_open_now && (
                    <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-500/12 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400">
                      <AlertCircle className="h-4 w-4" />
                      {restaurant.availability_reason ?? "Restaurant is closed and not accepting orders."}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-xl font-extrabold tracking-tight">Safe menu ({menuQuery.data?.dishes.length ?? 0})</h2>
                <p className="text-xs text-muted">
                  Filtered for {menuQuery.data?.effective_diet}
                  {menuQuery.data?.excluded_allergens.length
                    ? ` · Excluding ${menuQuery.data.excluded_allergens.join(", ")}`
                    : ""}
                  {menuQuery.data && menuQuery.data.filtered_out_count > 0
                    ? ` · ${menuQuery.data.filtered_out_count} dishes hidden for safety`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-2 sm:w-72">
                <Search className="h-4 w-4 text-muted" />
                <input
                  value={dishQuery}
                  onChange={(e) => setDishQuery(e.target.value)}
                  placeholder="Filter menu dishes..."
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {(menuQuery.data?.dishes ?? []).map((dish) => (
                <div key={dish.id} className="surface-card flex items-center gap-4 rounded-2xl p-4">
                  <FoodImage lookupKey={dish.name} alt={dish.name} className="h-20 w-20 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <DietBadge vegType={dish.veg_type} jainFriendly={dish.jain_friendly} />
                      <SpiceIndicator level={dish.spice_level} />
                      <span className="text-[11px] text-muted">{dish.eta_minutes} mins</span>
                    </div>
                    <h3 className="mt-1.5 truncate text-sm font-bold">{dish.name}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="font-extrabold text-[var(--text-primary)]">₹{dish.price}</span>
                      <span>★ {dish.rating}</span>
                      {dish.allergens.length > 0 && (
                        <span className="rounded-md bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          Contains: {dish.allergens.join(", ")}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!restaurant.is_open_now || addMutation.isPending}
                    onClick={() => addMutation.mutate(dish.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#FF6B35] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#E85A26] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="surface-card rounded-2xl p-8 text-center text-sm text-muted">
            Restaurant not found.
          </div>
        )}
      </div>
    </Layout>
  );
}
