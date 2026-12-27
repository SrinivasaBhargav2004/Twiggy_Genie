import { useState } from "react";
import {
  ChevronDown,
  History,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Plug,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  User,
  Users,
  X,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useAppStore } from "../lib/store";
import { TwiggyLogo } from "./Logo";

export function Navbar() {
  const { user, darkMode, toggleDarkMode, cartCount, setUser, setCartCount, pushToast } = useAppStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      void 0;
    }
    setUser(null, null);
    setCartCount(0);
    setProfileOpen(false);
    pushToast("Signed out safely.", "info");
    navigate("/");
  };

  const navLinks = user
    ? [
        { to: "/home", label: "Home" },
        { to: "/restaurants", label: "Restaurants" },
        { to: "/chat", label: "Genie AI", highlight: true },
        { to: "/group-orders", label: "Group" },
        { to: "/orders", label: "Orders" },
      ]
    : [
        { to: "/#how-it-works", label: "How it works" },
        { to: "/#safety", label: "Safety" },
      ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--surface-border)] bg-[var(--surface-bg)]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-4">
          <Link to={user ? "/home" : "/"} className="shrink-0">
            <TwiggyLogo />
          </Link>
          {user && (
            <Link
              to="/addresses"
              className="hidden items-center gap-1.5 rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-medium hover:border-[#FF6B35] lg:inline-flex"
            >
              <MapPin className="h-3.5 w-3.5 text-[#FF6B35]" />
              <span className="max-w-[160px] truncate">{user.profile.city}</span>
            </Link>
          )}
        </div>

        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => {
            const active = location.pathname === link.to;
            if (link.highlight) {
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-[#FF6B35] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#E85A26]"
                >
                  <Sparkles className="h-4 w-4" />
                  {link.label}
                </Link>
              );
            }
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`rounded-full px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-[#FF6B35]/12 text-[#FF6B35]"
                    : "text-muted hover:text-[var(--text-primary)]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="Toggle theme"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] text-muted transition hover:text-[#FF6B35]"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <>
              <Link
                to="/cart"
                className="relative flex h-9 items-center gap-1.5 rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 text-sm font-semibold transition hover:border-[#FF6B35]"
              >
                <ShoppingBag className="h-4 w-4 text-[#FF6B35]" />
                <span>{cartCount}</span>
              </Link>

              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 text-sm font-medium hover:border-[#FF6B35]"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#15803D] text-xs font-bold text-white">
                    {user.fullName.charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-[96px] truncate">{user.fullName.split(" ")[0]}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted" />
                </button>
                {profileOpen && (
                  <div
                    className="surface-card absolute right-0 mt-2 w-56 rounded-2xl p-2 shadow-xl"
                    onMouseLeave={() => setProfileOpen(false)}
                  >
                    <div className="border-b border-[var(--surface-border)] px-3 py-2">
                      <p className="truncate text-sm font-semibold">{user.fullName}</p>
                      <p className="truncate text-xs text-muted">{user.email}</p>
                    </div>
                    <div className="mt-1 space-y-0.5 text-sm">
                      <Link
                        to="/profile"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-[var(--surface-elevated)]"
                      >
                        <User className="h-4 w-4 text-muted" /> Profile
                      </Link>
                      <Link
                        to="/preferences"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-[var(--surface-elevated)]"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#15803D]" /> Dietary Preferences
                      </Link>
                      <Link
                        to="/addresses"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-[var(--surface-elevated)]"
                      >
                        <MapPin className="h-4 w-4 text-muted" /> Saved Addresses
                      </Link>
                      <Link
                        to="/orders"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-[var(--surface-elevated)]"
                      >
                        <History className="h-4 w-4 text-muted" /> Order History
                      </Link>
                      <Link
                        to="/group-orders"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-[var(--surface-elevated)]"
                      >
                        <Users className="h-4 w-4 text-muted" /> Group Orders
                      </Link>
                      <Link
                        to="/settings/mcp"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-[var(--surface-elevated)]"
                      >
                        <Plug className="h-4 w-4 text-[#FF6B35]" /> MCP Settings
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-red-600 hover:bg-red-500/10"
                      >
                        <LogOut className="h-4 w-4" /> Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="hidden items-center gap-2 md:flex">
              <Link
                to="/login"
                className="rounded-full px-4 py-2 text-sm font-semibold hover:text-[#FF6B35]"
              >
                Log in
              </Link>
              <Link
                to="/signup"
                className="rounded-full bg-[#FF6B35] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#E85A26]"
              >
                Start Ordering
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle menu"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] md:hidden"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {user ? (
              <>
                <Link to="/home" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">Home</Link>
                <Link to="/restaurants" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">Restaurants</Link>
                <Link to="/chat" onClick={() => setMenuOpen(false)} className="rounded-xl bg-[#FF6B35] px-3 py-2 text-sm font-semibold text-white">Genie AI Chat</Link>
                <Link to="/orders" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">Orders</Link>
                <Link to="/group-orders" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">Group Orders</Link>
                <Link to="/preferences" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">Dietary Preferences</Link>
                <Link to="/addresses" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">Saved Addresses</Link>
                <Link to="/settings/mcp" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">MCP Settings</Link>
                <Link to="/profile" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-elevated)]">Profile</Link>
                <button type="button" onClick={handleLogout} className="rounded-xl px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-500/10">Sign Out</button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={() => setMenuOpen(false)} className="rounded-xl px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-elevated)]">Log in</Link>
                <Link to="/signup" onClick={() => setMenuOpen(false)} className="rounded-xl bg-[#FF6B35] px-3 py-2 text-center text-sm font-semibold text-white">Start Ordering</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
