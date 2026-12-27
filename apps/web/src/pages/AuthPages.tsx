import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Layout } from "../components/Layout";
import { apiRequest } from "../lib/api";
import { ALLERGEN_OPTIONS, CITIES } from "../lib/food-images";
import { useAppStore, type AuthUser } from "../lib/store";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setUser = useAppStore((state) => state.setUser);
  const pushToast = useAppStore((state) => state.pushToast);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ user: AuthUser; token: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setUser(data.user, data.token);
      pushToast(`Welcome back, ${data.user.fullName.split(" ")[0]}!`, "success");
      navigate("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-md py-10">
        <div className="surface-card rounded-3xl p-8 shadow-sm">
          <h1 className="text-2xl font-extrabold tracking-tight">Welcome back</h1>
          <p className="mt-1 text-sm text-muted">Sign in to access your saved preferences, cart, and Genie AI.</p>

          {error && (
            <div className="mt-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#FF6B35] py-3 text-sm font-bold text-white transition hover:bg-[#E85A26] disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            New to Twiggy Genie?{" "}
            <Link to="/signup" className="font-semibold text-[#FF6B35] hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </Layout>
  );
}

export function SignUpPage() {
  const [searchParams] = useSearchParams();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<"veg" | "nonveg" | "jain" | "eggetarian">("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("400");
  const [language, setLanguage] = useState<"en" | "hi" | "hinglish" | "te" | "tenglish">("en");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setUser = useAppStore((state) => state.setUser);
  const pushToast = useAppStore((state) => state.pushToast);
  const navigate = useNavigate();

  const toggleAllergen = (code: string) => {
    setAllergens((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiRequest<{ user: AuthUser; token: string }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          email,
          password,
          city,
          diet,
          allergens,
          budget: budget ? Number(budget) : undefined,
          language,
        }),
      });
      setUser(data.user, data.token);
      pushToast("Account created! Your safety profile is active.", "success");
      const q = searchParams.get("q");
      navigate(q ? `/restaurants?query=${encodeURIComponent(q)}` : "/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign up failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="mx-auto max-w-2xl py-8">
        <div className="surface-card rounded-3xl p-8 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#15803D]">
            <ShieldCheck className="h-4 w-4" /> Protected food profile
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight">Create your Twiggy Genie account</h1>
          <p className="mt-1 text-sm text-muted">
            Your diet and allergy choices are enforced automatically across search, cart, AI chat, and MCP tools.
          </p>

          {error && (
            <div className="mt-4 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="aarav@example.com"
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Diet Preference</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as typeof diet)}
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              >
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Vegetarian</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Default Budget (₹)</label>
              <input
                type="number"
                min={50}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="400"
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">Preferred Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as typeof language)}
                className="w-full rounded-xl border border-[var(--surface-border)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm outline-none focus:border-[#FF6B35]"
              >
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
                <option value="hi">Hindi</option>
                <option value="tenglish">Tenglish</option>
                <option value="te">Telugu</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-muted">
                Allergens to Exclude
              </label>
              <div className="flex flex-wrap gap-2">
                {ALLERGEN_OPTIONS.map((item) => {
                  const active = allergens.includes(item.code);
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => toggleAllergen(item.code)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "border-red-500 bg-red-500/12 text-red-600 dark:text-red-400"
                          : "border-[var(--surface-border)] bg-[var(--surface-bg)] text-muted hover:border-[#FF6B35]"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#FF6B35] py-3 text-sm font-bold text-white transition hover:bg-[#E85A26] disabled:opacity-60"
              >
                {loading ? "Creating account..." : "Create Account & Start Ordering"}
              </button>
            </div>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-[#FF6B35] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </Layout>
  );
}
