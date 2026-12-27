import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Clock, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useAppStore } from "../lib/store";
import { DietBadge } from "./DietBadge";
import { FoodImage } from "./FoodImage";

export interface CartApiResponse {
  cart_id: string;
  cart_version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    open_hours: string;
    is_open: boolean;
    is_open_now: boolean;
    distance_km: number;
  } | null;
  items: {
    id: string;
    dish_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    quantity: number;
    unit_price: number;
    line_total: number;
  }[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number | null;
  budget_status: {
    default_budget: number | null;
    within_budget: boolean;
    requires_high_value_confirmation: boolean;
    warning?: string;
    exceeded_by: number;
  };
}

export function CartPanel({ compact = false }: { compact?: boolean }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { setCartCount, pushToast } = useAppStore();

  const cartQuery = useQuery({
    queryKey: ["cart"],
    queryFn: async () => {
      const data = await apiRequest<CartApiResponse>("/api/cart");
      setCartCount(data.item_count);
      return data;
    },
  });

  const updateQty = useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) =>
      apiRequest<CartApiResponse>(`/api/cart/items/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["cart"], data);
      setCartCount(data.item_count);
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const clearCartMutation = useMutation({
    mutationFn: () => apiRequest<CartApiResponse>("/api/cart", { method: "DELETE" }),
    onSuccess: (data) => {
      queryClient.setQueryData(["cart"], data);
      setCartCount(0);
      pushToast("Cart cleared.", "info");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const cart = cartQuery.data;

  if (cartQuery.isLoading) {
    return (
      <div className="space-y-3 p-4">
        <div className="h-6 w-2/3 animate-pulse rounded-lg bg-[var(--surface-elevated)]" />
        <div className="h-20 animate-pulse rounded-xl bg-[var(--surface-elevated)]" />
        <div className="h-16 animate-pulse rounded-xl bg-[var(--surface-elevated)]" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF6B35]/12 text-[#FF6B35]">
          <ShoppingBag className="h-6 w-6" />
        </div>
        <p className="text-sm font-semibold">Your cart is empty</p>
        <p className="mt-1 text-xs text-muted">
          Add dishes from a restaurant menu or ask Genie to build your meal.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between border-b border-[var(--surface-border)] px-4 py-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#FF6B35]">
            Live Cart
          </p>
          <p className="text-sm font-bold">{cart.restaurant?.name}</p>
          {cart.eta_minutes !== null && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted">
              <Clock className="h-3 w-3 text-[#15803D]" />
              Est. {cart.eta_minutes} mins
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => clearCartMutation.mutate()}
          className="rounded-lg p-1.5 text-muted hover:bg-red-500/10 hover:text-red-500"
          title="Clear cart"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
        {cart.items.map((item) => (
          <div
            key={item.id}
            className="flex items-center gap-3 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] p-2.5"
          >
            {!compact && (
              <FoodImage
                lookupKey={item.name}
                alt={item.name}
                className="h-12 w-12 shrink-0 rounded-lg"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{item.name}</p>
              <div className="mt-1 flex items-center gap-2">
                <DietBadge vegType={item.veg_type} jainFriendly={item.jain_friendly} />
                <span className="text-xs font-bold">₹{item.line_total}</span>
              </div>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] px-1 py-0.5">
              <button
                type="button"
                onClick={() => updateQty.mutate({ id: item.id, quantity: item.quantity - 1 })}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-[var(--surface-elevated)]"
                aria-label="Decrease quantity"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="w-5 text-center text-xs font-bold">{item.quantity}</span>
              <button
                type="button"
                onClick={() => updateQty.mutate({ id: item.id, quantity: item.quantity + 1 })}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-[var(--surface-elevated)]"
                aria-label="Increase quantity"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-[var(--surface-border)] bg-[var(--surface-card)] p-4">
        {cart.budget_status.warning && (
          <div className="mb-3 flex items-start gap-2 rounded-xl bg-amber-500/12 p-2.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{cart.budget_status.warning}</span>
          </div>
        )}

        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between text-muted">
            <span>Subtotal</span>
            <span>₹{cart.subtotal}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>Delivery fee</span>
            <span>₹{cart.delivery_fee}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>Taxes (5%)</span>
            <span>₹{cart.tax}</span>
          </div>
          <div className="flex justify-between border-t border-[var(--surface-border)] pt-2 text-sm font-bold">
            <span>Total payable</span>
            <span>₹{cart.total}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate("/checkout")}
          className="mt-3 w-full rounded-xl bg-[#FF6B35] py-2.5 text-sm font-bold text-white transition hover:bg-[#E85A26]"
        >
          Preview Order
        </button>
      </div>
    </div>
  );
}
