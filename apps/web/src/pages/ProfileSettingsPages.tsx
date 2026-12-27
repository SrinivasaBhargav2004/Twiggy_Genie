import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, MapPin, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Layout } from "../components/Layout";
import { API_BASE_URL, apiRequest } from "../lib/api";
import { ALLERGEN_OPTIONS, CITIES, CUISINE_LIST } from "../lib/food-images";
import { useAppStore, type AuthUser } from "../lib/store";

export function ProfilePage() {
  const { user, setUser, pushToast } = useAppStore();
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [city, setCity] = useState(user?.profile.city ?? "Bengaluru");
  const [language, setLanguage] = useState(user?.profile.language ?? "en");

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ user: AuthUser }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({ fullName, phone: phone || null, city, language }),
      }),
    onSuccess: (data) => {
      setUser(data.user);
      pushToast("Profile updated!", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  return (
    <Layout>
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-2xl font-extrabold tracking-tight">User Profile</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="surface-card space-y-4 rounded-3xl p-6"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Full Name</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Email</label>
            <input
              value={user?.email ?? ""}
              disabled
              className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-sm opacity-75"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">AI Assistant Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
              className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none"
            >
              <option value="en">English</option>
              <option value="hinglish">Hinglish</option>
              <option value="hi">Hindi</option>
              <option value="tenglish">Tenglish</option>
              <option value="te">Telugu</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="rounded-xl bg-[#FF6B35] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#E85A26] disabled:opacity-60"
          >
            {saveMutation.isPending ? "Saving..." : "Save Profile"}
          </button>
        </form>
      </div>
    </Layout>
  );
}

export function PreferencesPage() {
  const { user, setUser, pushToast } = useAppStore();
  const [diet, setDiet] = useState(user?.profile.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.profile.allergens ?? []);
  const [preferredCuisines, setPreferredCuisines] = useState<string[]>(
    user?.profile.preferredCuisines ?? [],
  );
  const [budget, setBudget] = useState(
    user?.profile.defaultBudgetPaise ? String(user.profile.defaultBudgetPaise / 100) : "",
  );

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ user: AuthUser }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify({
          diet,
          allergens,
          preferredCuisines,
          budget: budget.trim() ? Number(budget) : null,
        }),
      }),
    onSuccess: (data) => {
      setUser(data.user);
      pushToast("Safety & dietary preferences updated. Any active order previews were reset.", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  return (
    <Layout>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#15803D]">
            <ShieldCheck className="h-4 w-4" /> Enforced server-side
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Dietary & Allergy Preferences</h1>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="surface-card space-y-6 rounded-3xl p-6"
        >
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-muted">Diet Type</label>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(["veg", "jain", "eggetarian", "nonveg"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDiet(option)}
                  className={`rounded-xl border py-2.5 text-xs font-bold uppercase transition ${
                    diet === option
                      ? "border-[#15803D] bg-[#15803D]/12 text-[#15803D]"
                      : "border-[var(--surface-border)] bg-[var(--surface-bg)] text-muted"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-muted">Excluded Allergens</label>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_OPTIONS.map((item) => {
                const active = allergens.includes(item.code);
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => toggleItem(allergens, item.code, setAllergens)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-red-500 bg-red-500/12 text-red-600 dark:text-red-400"
                        : "border-[var(--surface-border)] bg-[var(--surface-bg)] text-muted"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-muted">Preferred Cuisines</label>
            <div className="flex flex-wrap gap-2">
              {CUISINE_LIST.map((cuisine) => {
                const active = preferredCuisines.includes(cuisine);
                return (
                  <button
                    key={cuisine}
                    type="button"
                    onClick={() => toggleItem(preferredCuisines, cuisine, setPreferredCuisines)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-[#FF6B35] bg-[#FF6B35]/12 text-[#FF6B35]"
                        : "border-[var(--surface-border)] bg-[var(--surface-bg)] text-muted"
                    }`}
                  >
                    {cuisine}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">Default Order Budget (₹)</label>
            <input
              type="number"
              min={50}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="e.g. 500"
              className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
            />
          </div>

          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="rounded-xl bg-[#15803D] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#116831]"
          >
            {saveMutation.isPending ? "Saving..." : "Save Safety Preferences"}
          </button>
        </form>
      </div>
    </Layout>
  );
}

export function AddressesPage() {
  const queryClient = useQueryClient();
  const { setUser, pushToast } = useAppStore();
  const [label, setLabel] = useState("Work");
  const [line1, setLine1] = useState("");
  const [city, setCity] = useState("Bengaluru");

  const query = useQuery({
    queryKey: ["addresses"],
    queryFn: () =>
      apiRequest<{
        addresses: { id: string; label: string; line1: string; city: string; isDefault: boolean }[];
      }>("/api/addresses"),
  });

  const refreshProfile = async () => {
    const me = await apiRequest<{ user: AuthUser }>("/api/auth/me");
    setUser(me.user);
  };

  const addMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/addresses", {
        method: "POST",
        body: JSON.stringify({ label, line1, city, isDefault: true }),
      }),
    onSuccess: async () => {
      setLine1("");
      queryClient.invalidateQueries({ queryKey: ["addresses"] });
      await refreshProfile();
      pushToast("Address added and set as active.", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/addresses/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isDefault: true }),
      }),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ["addresses"] });
      await refreshProfile();
      pushToast("Default delivery address updated.", "success");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/addresses/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["addresses"] });
      pushToast("Address removed.", "info");
    },
  });

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-extrabold tracking-tight">Saved Addresses</h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            addMutation.mutate();
          }}
          className="surface-card grid gap-3 rounded-3xl p-5 sm:grid-cols-4"
        >
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
            placeholder="Label (Home, Work)"
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
          />
          <input
            value={line1}
            onChange={(e) => setLine1(e.target.value)}
            required
            placeholder="Full street address"
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none sm:col-span-2"
          />
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            type="submit"
            disabled={addMutation.isPending}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B35] px-4 py-2 text-sm font-bold text-white hover:bg-[#E85A26] sm:col-span-4 sm:w-fit"
          >
            <Plus className="h-4 w-4" /> Save & Set Default
          </button>
        </form>

        <div className="space-y-3">
          {(query.data?.addresses ?? []).map((addr) => (
            <div key={addr.id} className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 text-[#FF6B35]" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{addr.label}</span>
                    {addr.isDefault && (
                      <span className="rounded-full bg-[#15803D]/12 px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted">{addr.line1}, {addr.city}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!addr.isDefault && (
                  <button
                    type="button"
                    onClick={() => setDefaultMutation.mutate(addr.id)}
                    className="rounded-lg border border-[var(--surface-border)] px-3 py-1.5 text-xs font-semibold hover:border-[#FF6B35]"
                  >
                    Set Default
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(addr.id)}
                  className="rounded-lg p-1.5 text-muted hover:bg-red-500/10 hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}

export function McpSettingsPage() {
  const queryClient = useQueryClient();
  const pushToast = useAppStore((state) => state.pushToast);
  const [label, setLabel] = useState("Claude Desktop / MCP Inspector");
  const [newToken, setNewToken] = useState<string | null>(null);
  const mcpUrl = API_BASE_URL
    ? `${API_BASE_URL.replace(/\/+$/, "")}/mcp`
    : `${window.location.origin}/mcp`;

  const tokensQuery = useQuery({
    queryKey: ["mcp-tokens"],
    queryFn: () =>
      apiRequest<{
        tokens: {
          id: string;
          label: string;
          prefix: string;
          lastUsedAt: string | null;
          revokedAt: string | null;
          createdAt: string;
        }[];
      }>("/api/mcp/tokens"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ token: { token: string } }>("/api/mcp/tokens", {
        method: "POST",
        body: JSON.stringify({ label, expiresInDays: 30 }),
      }),
    onSuccess: (data) => {
      setNewToken(data.token.token);
      queryClient.invalidateQueries({ queryKey: ["mcp-tokens"] });
      pushToast("MCP bearer token generated! Copy it now.", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/mcp/tokens/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mcp-tokens"] });
      pushToast("MCP token revoked.", "info");
    },
  });

  const copyText = (text: string) => {
    void navigator.clipboard.writeText(text);
    pushToast("Copied to clipboard!", "success");
  };

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">MCP Connection Settings</h1>
          <p className="text-sm text-muted">
            Connect Claude, ChatGPT, Gemini, Cursor, or MCP Inspector directly to Twiggy Genie using Streamable HTTP.
          </p>
        </div>

        <div className="surface-card space-y-3 rounded-3xl p-6">
          <p className="text-xs font-bold uppercase tracking-wide text-[#FF6B35]">Streamable HTTP Endpoint</p>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5">
            <code className="flex-1 truncate text-sm">{mcpUrl}</code>
            <button
              type="button"
              onClick={() => copyText(mcpUrl)}
              className="rounded-lg p-1.5 text-muted hover:text-[#FF6B35]"
            >
              <Copy className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs text-muted">
            Required header: <code>Authorization: Bearer &lt;your_token&gt;</code>
          </p>
        </div>

        <div className="surface-card space-y-4 rounded-3xl p-6">
          <h2 className="text-base font-bold">Generate Bearer Token</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              className="flex-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none"
            />
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF6B35] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#E85A26]"
            >
              <KeyRound className="h-4 w-4" /> Create Token
            </button>
          </form>

          {newToken && (
            <div className="rounded-2xl border border-[#15803D]/35 bg-[#15803D]/10 p-4 text-xs">
              <p className="font-bold text-[#15803D]">Save this token now — it is shown only once:</p>
              <div className="mt-2 flex items-center gap-2 rounded-lg bg-[var(--surface-card)] p-2">
                <code className="flex-1 break-all">{newToken}</code>
                <button
                  type="button"
                  onClick={() => copyText(newToken)}
                  className="rounded-md p-1 text-muted hover:text-[#15803D]"
                >
                  <Copy className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="surface-card rounded-3xl p-6">
          <h2 className="mb-3 text-base font-bold">Active & Recent Tokens</h2>
          <div className="space-y-2">
            {(tokensQuery.data?.tokens ?? []).map((tok) => (
              <div
                key={tok.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--surface-border)] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-bold">{tok.label}</p>
                  <p className="font-mono text-muted">
                    {tok.prefix}… · {tok.revokedAt ? "Revoked" : "Active"}
                  </p>
                </div>
                {!tok.revokedAt && (
                  <button
                    type="button"
                    onClick={() => revokeMutation.mutate(tok.id)}
                    className="rounded-lg border border-red-500/35 px-3 py-1 font-semibold text-red-600 hover:bg-red-500/10"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}

export function GroupOrdersPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pushToast = useAppStore((state) => state.pushToast);
  const [groupName, setGroupName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dishIdInput, setDishIdInput] = useState("");

  const groupsQuery = useQuery({
    queryKey: ["group-carts"],
    queryFn: () =>
      apiRequest<{
        groups: { id: string; name: string; invite_code: string; role: string; status: string; member_count: number; item_count: number }[];
      }>("/api/group-carts"),
  });

  const detailQuery = useQuery({
    queryKey: ["group-cart", selectedId],
    queryFn: () =>
      apiRequest<{
        group: {
          id: string;
          name: string;
          invite_code: string;
          is_owner: boolean;
          status: string;
          total: number;
          members: { user_id: string; name: string; role: string; diet: string; subtotal: number }[];
          items: { id: string; dish_name: string; added_by_name: string; quantity: number; line_total: number }[];
        };
      }>(`/api/group-carts/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ group: { id: string } }>("/api/group-carts", {
        method: "POST",
        body: JSON.stringify({ name: groupName }),
      }),
    onSuccess: (data) => {
      setGroupName("");
      setSelectedId(data.group.id);
      queryClient.invalidateQueries({ queryKey: ["group-carts"] });
      pushToast("Group cart created!", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const joinMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ group: { id: string } }>("/api/group-carts/join", {
        method: "POST",
        body: JSON.stringify({ inviteCode }),
      }),
    onSuccess: (data) => {
      setInviteCode("");
      setSelectedId(data.group.id);
      queryClient.invalidateQueries({ queryKey: ["group-carts"] });
      pushToast("Joined group cart!", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const addItemMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/group-carts/${selectedId}/items`, {
        method: "POST",
        body: JSON.stringify({ dishId: dishIdInput.trim(), quantity: 1 }),
      }),
    onSuccess: () => {
      setDishIdInput("");
      queryClient.invalidateQueries({ queryKey: ["group-cart", selectedId] });
      pushToast("Dish added to group cart!", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  const checkoutMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/group-carts/${selectedId}/checkout`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      pushToast("Group items moved to owner checkout cart.", "success");
      navigate("/checkout");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  return (
    <Layout>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Group Orders</h1>
          <p className="text-sm text-muted">
            Order together with combined dietary and allergen enforcement. Only the owner can place the final order.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="surface-card flex gap-2 rounded-2xl p-4"
          >
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              required
              placeholder="New group name (e.g. Friday Lunch)"
              className="flex-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
            />
            <button type="submit" className="rounded-xl bg-[#FF6B35] px-4 py-2 text-sm font-bold text-white">
              Create
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              joinMutation.mutate();
            }}
            className="surface-card flex gap-2 rounded-2xl p-4"
          >
            <input
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              required
              placeholder="Enter invite code"
              className="flex-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
            />
            <button type="submit" className="rounded-xl bg-[#15803D] px-4 py-2 text-sm font-bold text-white">
              Join
            </button>
          </form>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-2.5">
            {(groupsQuery.data?.groups ?? []).map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => setSelectedId(group.id)}
                className={`surface-card w-full rounded-2xl p-4 text-left transition ${
                  selectedId === group.id ? "border-[#FF6B35]" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{group.name}</span>
                  <span className="rounded-full bg-[var(--surface-elevated)] px-2 py-0.5 text-[10px] font-bold">
                    {group.role}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Invite: <code>{group.invite_code}</code> · {group.member_count} member(s) · {group.item_count} item(s)
                </p>
              </button>
            ))}
          </div>

          <div className="surface-card rounded-3xl p-6 lg:col-span-2">
            {!detailQuery.data?.group ? (
              <div className="py-12 text-center text-sm text-muted">
                <Users className="mx-auto mb-2 h-8 w-8 opacity-60" />
                Select or create a group cart to view items and member totals.
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-extrabold">{detailQuery.data.group.name}</h2>
                    <p className="text-xs text-muted">
                      Share invite code: <strong className="font-mono">{detailQuery.data.group.invite_code}</strong>
                    </p>
                  </div>
                  <span className="text-lg font-extrabold text-[#15803D]">
                    ₹{detailQuery.data.group.total}
                  </span>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addItemMutation.mutate();
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={dishIdInput}
                    onChange={(e) => setDishIdInput(e.target.value)}
                    placeholder="Dish ID (e.g. D0001)"
                    required
                    className="flex-1 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3 py-2 text-sm outline-none"
                  />
                  <button type="submit" className="rounded-xl bg-[#FF6B35] px-4 py-2 text-sm font-bold text-white">
                    Add Dish
                  </button>
                </form>

                <div className="space-y-2 text-xs">
                  <p className="font-bold uppercase tracking-wide text-muted">Members</p>
                  {detailQuery.data.group.members.map((m) => (
                    <div key={m.user_id} className="flex justify-between rounded-xl bg-[var(--surface-elevated)] px-3 py-2">
                      <span>{m.name} ({m.diet.toUpperCase()})</span>
                      <span className="font-bold">₹{m.subtotal}</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 text-xs">
                  <p className="font-bold uppercase tracking-wide text-muted">Items</p>
                  {detailQuery.data.group.items.map((item) => (
                    <div key={item.id} className="flex justify-between rounded-xl border border-[var(--surface-border)] px-3 py-2">
                      <span>{item.quantity}× {item.dish_name} <span className="text-muted">by {item.added_by_name}</span></span>
                      <span className="font-bold">₹{item.line_total}</span>
                    </div>
                  ))}
                </div>

                {detailQuery.data.group.is_owner && detailQuery.data.group.items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => checkoutMutation.mutate()}
                    className="w-full rounded-xl bg-[#15803D] py-3 text-sm font-bold text-white hover:bg-[#116831]"
                  >
                    Move to Owner Checkout
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
