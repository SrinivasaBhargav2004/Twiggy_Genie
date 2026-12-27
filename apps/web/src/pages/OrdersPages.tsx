import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Package, Truck, XCircle } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { API_BASE_URL, apiRequest, getStoredToken } from "../lib/api";
import { useAppStore } from "../lib/store";

interface OrderRecord {
  id: string;
  order_number: string;
  status: string;
  restaurant_name: string;
  total: number;
  eta_minutes: number;
  delivery_address: string;
  cancel_reason: string | null;
  created_at: string;
  items: { dish_id: string; dish_name: string; quantity: number; line_total: number }[];
  status_history: { status: string; note: string; created_at: string }[];
}

const TIMELINE_STEPS = [
  { key: "PLACED", label: "Order Placed", icon: Package },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { key: "PREPARING", label: "Preparing", icon: Clock },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery", icon: Truck },
  { key: "DELIVERED", label: "Delivered", icon: CheckCircle2 },
];

export function OrderHistoryPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["orders"],
    queryFn: () => apiRequest<{ orders: OrderRecord[] }>("/api/orders"),
  });

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-5">
        <h1 className="text-2xl font-extrabold tracking-tight">Order History</h1>
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-[var(--surface-elevated)]" />
            ))}
          </div>
        ) : (data?.orders ?? []).length === 0 ? (
          <div className="surface-card rounded-3xl p-12 text-center">
            <p className="text-base font-bold">No orders placed yet</p>
            <Link
              to="/chat"
              className="mt-4 inline-flex rounded-xl bg-[#FF6B35] px-5 py-2.5 text-sm font-bold text-white"
            >
              Order with Genie AI
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {(data?.orders ?? []).map((order) => (
              <Link
                key={order.id}
                to={`/orders/${order.id}/track`}
                className="surface-card block rounded-2xl p-5 transition hover:border-[#FF6B35]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-mono text-muted">{order.order_number}</p>
                    <h2 className="text-base font-bold">{order.restaurant_name}</h2>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      order.status === "CANCELLED"
                        ? "bg-red-500/12 text-red-600"
                        : order.status === "DELIVERED"
                          ? "bg-[#15803D]/12 text-[#15803D]"
                          : "bg-[#FF6B35]/12 text-[#FF6B35]"
                    }`}
                  >
                    {order.status.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted">
                  {order.items.map((item) => `${item.quantity}× ${item.dish_name}`).join(", ")}
                </p>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[var(--text-primary)]">₹{order.total}</span>
                  <span className="text-muted">{new Date(order.created_at).toLocaleString()}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}

export function OrderTrackingPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const pushToast = useAppStore((state) => state.pushToast);
  const [liveOrder, setLiveOrder] = useState<OrderRecord | null>(null);

  const query = useQuery({
    queryKey: ["order", id],
    queryFn: () => apiRequest<{ order: OrderRecord; cancellable: boolean }>(`/api/orders/${id}`),
    enabled: Boolean(id),
  });

  useEffect(() => {
    if (!id) return;
    const token = getStoredToken();
    const controller = new AbortController();

    async function connectStream() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/orders/${id}/stream`, {
          headers: {
            Accept: "text/event-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            const lines = block.split("\n");
            let eventName = "";
            let dataLine = "";
            for (const line of lines) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              if (line.startsWith("data:")) dataLine += line.slice(5).trim();
            }
            if (!dataLine) continue;
            const payload = JSON.parse(dataLine);
            if (eventName === "snapshot" && payload.order) {
              setLiveOrder(payload.order);
            } else if (eventName === "status" && payload.status) {
              queryClient.invalidateQueries({ queryKey: ["order", id] });
              setLiveOrder((prev) =>
                prev
                  ? {
                      ...prev,
                      status: payload.status,
                      status_history: [
                        ...prev.status_history,
                        {
                          status: payload.status,
                          note: payload.note,
                          created_at: payload.timestamp,
                        },
                      ],
                    }
                  : prev,
              );
            }
          }
        }
      } catch {
        return;
      }
    }

    void connectStream();
    return () => controller.abort();
  }, [id, queryClient]);

  const cancelMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ order: OrderRecord }>(`/api/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by user from tracking page" }),
      }),
    onSuccess: (data) => {
      setLiveOrder(data.order);
      queryClient.invalidateQueries({ queryKey: ["order", id] });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      pushToast("Order cancelled.", "info");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const order = liveOrder ?? query.data?.order;
  const activeStepIndex = order
    ? TIMELINE_STEPS.findIndex((step) => step.key === order.status)
    : -1;
  const canCancel = order ? ["PLACED", "ACCEPTED"].includes(order.status) : false;

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-mono text-muted">{order?.order_number ?? "Loading..."}</p>
            <h1 className="text-2xl font-extrabold tracking-tight">Live Order Tracking</h1>
          </div>
          {canCancel && (
            <button
              type="button"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-500/20"
            >
              <XCircle className="h-4 w-4" /> Cancel Order
            </button>
          )}
        </div>

        {!order ? (
          <div className="h-64 animate-pulse rounded-3xl bg-[var(--surface-elevated)]" />
        ) : (
          <>
            <div className="surface-card rounded-3xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold">{order.restaurant_name}</h2>
                  <p className="text-xs text-muted">{order.delivery_address}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted">Est. delivery</p>
                  <p className="text-lg font-extrabold text-[#15803D]">{order.eta_minutes} mins</p>
                </div>
              </div>

              {order.status === "CANCELLED" ? (
                <div className="mt-6 rounded-2xl bg-red-500/12 p-4 text-sm font-semibold text-red-600">
                  Order Cancelled — {order.cancel_reason ?? "Cancelled by user"}
                </div>
              ) : (
                <div className="mt-8 grid gap-4 sm:grid-cols-5">
                  {TIMELINE_STEPS.map((step, idx) => {
                    const completed = idx <= activeStepIndex;
                    const Icon = step.icon;
                    return (
                      <div key={step.key} className="flex flex-col items-center text-center">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-full transition ${
                            completed
                              ? "bg-[#15803D] text-white shadow-sm"
                              : "border border-[var(--surface-border)] bg-[var(--surface-bg)] text-muted"
                          }`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <p className={`mt-2 text-xs font-semibold ${completed ? "text-[#15803D]" : "text-muted"}`}>
                          {step.label}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="surface-card rounded-3xl p-6">
              <h3 className="text-base font-bold">Order Items</h3>
              <div className="mt-3 space-y-2 text-sm">
                {order.items.map((item) => (
                  <div key={item.dish_id} className="flex justify-between">
                    <span>{item.quantity} × {item.dish_name}</span>
                    <span className="font-semibold">₹{item.line_total}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t border-[var(--surface-border)] pt-2 font-extrabold">
                  <span>Total paid</span>
                  <span>₹{order.total}</span>
                </div>
              </div>
            </div>

            <div className="surface-card rounded-3xl p-6">
              <h3 className="text-base font-bold">Status Updates</h3>
              <div className="mt-3 space-y-3">
                {order.status_history.map((entry, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-4 border-l-2 border-[#15803D] pl-3 text-xs">
                    <div>
                      <p className="font-bold">{entry.status.replace(/_/g, " ")}</p>
                      <p className="text-muted">{entry.note}</p>
                    </div>
                    <span className="shrink-0 text-muted">
                      {new Date(entry.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
