import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Clock,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  Zap,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { FoodImage } from "../components/FoodImage";
import { Layout } from "../components/Layout";
import { TwiggyLogo } from "../components/Logo";
import { CUISINE_LIST } from "../lib/food-images";
import { useAppStore } from "../lib/store";

const SHOWCASE_RESTAURANTS = [
  { name: "Chaat Hub 1", city: "Bengaluru", cuisine: "South Indian", rating: 4.7, eta: "22 mins", tag: "Veg & Jain options" },
  { name: "Nizam Biryani House", city: "Hyderabad", cuisine: "Biryani", rating: 4.6, eta: "26 mins", tag: "Spicy favourites" },
  { name: "Spice Route Kitchen", city: "Mumbai", cuisine: "North Indian", rating: 4.5, eta: "24 mins", tag: "Allergen checked" },
  { name: "Green Bowl Studio", city: "Pune", cuisine: "Healthy", rating: 4.8, eta: "18 mins", tag: "Fast delivery" },
];

export function LandingPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const navigate = useNavigate();
  const user = useAppStore((state) => state.user);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate(`/signup?q=${encodeURIComponent(searchQuery.trim())}`);
      return;
    }
    navigate(`/restaurants?query=${encodeURIComponent(searchQuery.trim())}`);
  };

  return (
    <Layout fullWidth>
      <section className="mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 lg:pt-18">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <motion.div
            initial={{ opacity: 0.92, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="lg:col-span-7"
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-[#15803D]/25 bg-[#15803D]/10 px-3.5 py-1.5 text-xs font-semibold text-[#15803D]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Server-enforced dietary & allergen guardrails
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              Order exactly what you crave,{" "}
              <span className="text-[#FF6B35]">safely</span> by conversation.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
              Tell Twiggy Genie your budget, spice level, delivery time, and allergies in English,
              Hinglish, Hindi, Telugu, or Tenglish. Built on the official Model Context Protocol
              with verified confirmation before every order.
            </p>

            <form
              onSubmit={handleSearch}
              className="surface-card mt-7 flex max-w-xl items-center gap-2 rounded-2xl p-2 shadow-sm"
            >
              <Search className="ml-2.5 h-5 w-5 shrink-0 text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Try: spicy veg biryani under ₹300..."
                className="w-full bg-transparent py-2 text-sm outline-none placeholder:text-muted"
              />
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-[#FF6B35] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#E85A26]"
              >
                Search
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to={user ? "/home" : "/signup"}
                className="inline-flex items-center gap-2 rounded-full bg-[#FF6B35] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#E85A26]"
              >
                Start Ordering
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to={user ? "/chat" : "/login"}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] px-6 py-3 text-sm font-bold transition hover:border-[#FF6B35] hover:text-[#FF6B35]"
              >
                <Sparkles className="h-4 w-4 text-[#FF6B35]" />
                Try Genie AI
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap gap-6 text-sm text-muted">
              <div><strong className="text-[var(--text-primary)]">120</strong> restaurants</div>
              <div><strong className="text-[var(--text-primary)]">3,000</strong> verified dishes</div>
              <div><strong className="text-[var(--text-primary)]">6</strong> Indian cities</div>
              <div><strong className="text-[var(--text-primary)]">8+</strong> MCP tools</div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0.92, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="lg:col-span-5"
          >
            <div className="surface-card overflow-hidden rounded-3xl p-4 shadow-xl">
              <FoodImage
                lookupKey="Biryani"
                alt="Fresh Indian biryani feast"
                className="h-60 w-full rounded-2xl"
              />
              <div className="mt-4 space-y-2.5">
                <div className="rounded-2xl bg-[var(--surface-elevated)] p-3 text-sm">
                  “Order something spicy under ₹300 in 30 mins, no peanuts, I’m vegetarian.”
                </div>
                <div className="flex items-center gap-2 rounded-2xl border border-[#15803D]/25 bg-[#15803D]/10 px-3.5 py-2.5 text-xs font-semibold text-[#15803D]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  Verified veg · Peanut-free · ETA 24 mins · Confirmation required
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">Popular cuisines</h2>
            <p className="mt-1 text-sm text-muted">Curated across Bengaluru, Mumbai, Delhi, Hyderabad, Pune & Chennai</p>
          </div>
          <Link to={user ? "/restaurants" : "/signup"} className="text-sm font-semibold text-[#FF6B35] hover:underline">
            Explore all
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {CUISINE_LIST.map((cuisine) => (
            <Link
              key={cuisine}
              to={user ? `/restaurants?cuisine=${encodeURIComponent(cuisine)}` : "/signup"}
              className="surface-card group overflow-hidden rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="h-28 overflow-hidden">
                <FoodImage
                  lookupKey={cuisine}
                  alt={cuisine}
                  className="h-full w-full transition duration-300 group-hover:scale-105"
                />
              </div>
              <div className="flex items-center justify-between px-3.5 py-3">
                <span className="text-sm font-bold">{cuisine}</span>
                <ArrowRight className="h-4 w-4 text-muted transition group-hover:text-[#FF6B35]" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <h2 className="text-2xl font-extrabold tracking-tight">How Twiggy Genie works</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {[
            {
              icon: Sparkles,
              title: "1. Chat naturally",
              text: "Share cravings, budget, spice level, ETA, or dietary needs in English, Hinglish, Hindi, Telugu, or Tenglish.",
            },
            {
              icon: ShieldCheck,
              title: "2. Real MCP guardrails",
              text: "Every search, menu lookup, and cart mutation passes through deterministic backend checks for diet, allergens, hours, and ETA.",
            },
            {
              icon: Lock,
              title: "3. Confirmed checkout",
              text: "A single-use 5-minute confirmation ID binds your cart, address, and total. Orders above ₹2,000 require a second explicit approval.",
            },
          ].map((step) => (
            <div key={step.title} className="surface-card rounded-2xl p-6">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF6B35]/12 text-[#FF6B35]">
                <step.icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <h2 className="text-2xl font-extrabold tracking-tight">Featured kitchens</h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SHOWCASE_RESTAURANTS.map((rest) => (
            <Link
              key={rest.name}
              to={user ? `/restaurants?query=${encodeURIComponent(rest.cuisine)}` : "/signup"}
              className="surface-card overflow-hidden rounded-2xl transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <FoodImage lookupKey={rest.cuisine} alt={rest.name} className="h-36 w-full" />
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{rest.name}</span>
                  <span className="rounded-lg bg-[#15803D] px-2 py-0.5 text-xs font-bold text-white">
                    {rest.rating}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">{rest.cuisine} · {rest.city}</p>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-muted">
                    <Clock className="h-3.5 w-3.5 text-[#FF6B35]" /> {rest.eta}
                  </span>
                  <span className="font-semibold text-[#15803D]">{rest.tag}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section id="safety" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="surface-card grid gap-8 rounded-3xl p-8 lg:grid-cols-2 lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#15803D]">
              <Zap className="h-4 w-4" /> Safety by architecture
            </span>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight">
              Never trust a prompt alone with food allergies.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Twiggy Genie enforces vegetarian, Jain, eggetarian, and allergen rules in PostgreSQL
              and backend TypeScript services—blocking peanut, dairy, gluten, soy, egg, tree nut,
              and shellfish conflicts even against prompt injections hidden inside restaurant
              descriptions.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {["Veg & Jain Verified", "Peanut vs Tree Nut", "Prompt-Injection Hardened", "MCP Standard"].map(
                (badge) => (
                  <span
                    key={badge}
                    className="rounded-full border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 py-1 text-xs font-semibold"
                  >
                    {badge}
                  </span>
                ),
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl bg-[var(--surface-elevated)] p-5">
              <UtensilsCrossed className="h-6 w-6 text-[#FF6B35]" />
              <p className="mt-3 text-sm font-bold">Strict Diet Lock</p>
              <p className="mt-1 text-xs text-muted">AI tool calls cannot downgrade saved diet constraints.</p>
            </div>
            <div className="rounded-2xl bg-[var(--surface-elevated)] p-5">
              <Lock className="h-6 w-6 text-[#15803D]" />
              <p className="mt-3 text-sm font-bold">Single-Use Tokens</p>
              <p className="mt-1 text-xs text-muted">Confirmations expire in 5 min and invalidate on cart edit.</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="mt-10 border-t border-[var(--surface-border)] bg-[var(--surface-card)]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
          <TwiggyLogo />
          <div className="flex flex-wrap gap-5 text-sm text-muted">
            <Link to="/signup" className="hover:text-[#FF6B35]">Create account</Link>
            <Link to="/login" className="hover:text-[#FF6B35]">Sign in</Link>
            <Link to="/settings/mcp" className="hover:text-[#FF6B35]">MCP Endpoint</Link>
          </div>
          <p className="text-xs text-muted">Twiggy Genie · Powered by MCP & Gemini</p>
        </div>
      </footer>
    </Layout>
  );
}
