import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, Lock, ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { CartPanel } from "../components/CartPanel";
import { Layout } from "../components/Layout";
import { apiRequest } from "../lib/api";
import { useAppStore } from "../lib/store";

interface PreviewResponse {
  confirmation_id: string;
  status: string;
  restaurant: { id: string; name: string; city: string };
  items: { dish_id: string; name: string; quantity: number; line_total: number }[];
  delivery_address: string;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  budget_warning?: string;
  requires_high_value_confirmation: boolean;
  high_value_threshold: number;
  expires_at: string;
}

export function CartPage() {
  return (
    <Layout>
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-4 text-2xl font-extrabold tracking-tight">Your Cart</h1>
        <div className="surface-card overflow-hidden rounded-3xl">
          <CartPanel />
        </div>
      </div>
    </Layout>
  );
}

export function CheckoutPage() {
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [highValueToken, setHighValueToken] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { setCartCount, pushToast } = useAppStore();

  const previewMutation = useMutation({
    mutationFn: () =>
      apiRequest<PreviewResponse>("/api/orders/preview", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: (data) => {
      setPreview(data);
      setHighValueToken(null);
      setStepError(null);
    },
    onError: (err: Error) => {
      setStepError(err.message);
      pushToast(err.message, "error");
    },
  });

  const highValueAckMutation = useMutation({
    mutationFn: (confirmationId: string) =>
      apiRequest<{ high_value_confirmation_id: string }>("/api/orders/confirm-high-value", {
        method: "POST",
        body: JSON.stringify({ confirmation_id: confirmationId }),
      }),
    onSuccess: (data) => {
      setHighValueToken(data.high_value_confirmation_id);
      setStepError(null);
      pushToast("High-value approval recorded. Confirm once more to place order.", "info");
    },
    onError: (err: Error) => {
      setStepError(err.message);
      pushToast(err.message, "error");
    },
  });

  const placeMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ order: { id: string; order_number: string } }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: preview?.confirmation_id,
          ...(highValueToken ? { high_value_confirmation_id: highValueToken } : {}),
        }),
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      setCartCount(0);
      pushToast(`Order ${data.order.order_number} placed!`, "success");
      navigate(`/orders/${data.order.id}/track`);
    },
    onError: (err: Error) => {
      setStepError(err.message);
      pushToast(err.message, "error");
    },
  });

  return (
    <Layout>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Order Confirmation</h1>
          <p className="text-sm text-muted">
            Every order uses a single-use, 5-minute expiring confirmation ID verified on the backend.
          </p>
        </div>

        {stepError && (
          <div className="rounded-2xl bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">
            {stepError}
          </div>
        )}

        {!preview ? (
          <div className="surface-card rounded-3xl p-8 text-center">
            <Lock className="mx-auto h-10 w-10 text-[#FF6B35]" />
            <h2 className="mt-3 text-lg font-bold">Generate secure order preview</h2>
            <p className="mt-1 text-sm text-muted">
              We will re-verify dietary safety, allergens, restaurant opening hours, prices, and ETA.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/cart"
                className="rounded-xl border border-[var(--surface-border)] px-5 py-2.5 text-sm font-semibold"
              >
                Back to Cart
              </Link>
              <button
                type="button"
                disabled={previewMutation.isPending}
                onClick={() => previewMutation.mutate()}
                className="rounded-xl bg-[#FF6B35] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#E85A26] disabled:opacity-60"
              >
                {previewMutation.isPending ? "Validating..." : "Generate Preview"}
              </button>
            </div>
          </div>
        ) : (
          <div className="surface-card space-y-5 rounded-3xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-border)] pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#15803D]">
                  Verified Preview
                </p>
                <h2 className="text-lg font-extrabold">{preview.restaurant.name}</h2>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-elevated)] px-3 py-1 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5 text-[#FF6B35]" />
                ETA {preview.eta_minutes} mins
              </span>
            </div>

            <div className="space-y-2 text-sm">
              {preview.items.map((item) => (
                <div key={item.dish_id} className="flex justify-between">
                  <span>{item.quantity} × {item.name}</span>
                  <span className="font-semibold">₹{item.line_total}</span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 border-t border-[var(--surface-border)] pt-3 text-sm">
              <div className="flex justify-between text-muted">
                <span>Subtotal</span>
                <span>₹{preview.subtotal}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Delivery fee</span>
                <span>₹{preview.delivery_fee}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Taxes</span>
                <span>₹{preview.tax}</span>
              </div>
              <div className="flex justify-between pt-2 text-base font-extrabold">
                <span>Total payable</span>
                <span>₹{preview.total}</span>
              </div>
            </div>

            <div className="rounded-2xl bg-[var(--surface-elevated)] p-3.5 text-xs">
              <p className="font-semibold">Delivering to:</p>
              <p className="mt-0.5 text-muted">{preview.delivery_address}</p>
              <p className="mt-2 font-mono text-[11px] text-muted">
                Confirmation ID: {preview.confirmation_id.slice(0, 18)}… · Expires{" "}
                {new Date(preview.expires_at).toLocaleTimeString()}
              </p>
            </div>

            {preview.budget_warning && (
              <div className="flex items-start gap-2 rounded-2xl bg-amber-500/12 p-3.5 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{preview.budget_warning}</span>
              </div>
            )}

            {preview.requires_high_value_confirmation && !highValueToken ? (
              <div className="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  Step 1 of 2: High-value confirmation required (total exceeds ₹{preview.high_value_threshold})
                </p>
                <button
                  type="button"
                  disabled={highValueAckMutation.isPending}
                  onClick={() => highValueAckMutation.mutate(preview.confirmation_id)}
                  className="w-full rounded-xl bg-amber-600 py-3 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {highValueAckMutation.isPending
                    ? "Recording approval..."
                    : `I confirm the high-value total of ₹${preview.total}`}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {highValueToken && (
                  <div className="flex items-center gap-2 rounded-xl bg-[#15803D]/12 px-3 py-2 text-xs font-semibold text-[#15803D]">
                    <CheckCircle2 className="h-4 w-4" />
                    High-value approval verified. Ready for final confirmation.
                  </div>
                )}
                <button
                  type="button"
                  disabled={placeMutation.isPending}
                  onClick={() => placeMutation.mutate()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#15803D] py-3 text-sm font-bold text-white hover:bg-[#116831] disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {placeMutation.isPending ? "Placing order..." : `Confirm & Place Order (₹${preview.total})`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
