import { useEffect, useRef, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { apiRequest } from "./lib/api";
import { useAppStore, type AuthUser } from "./lib/store";
import { LoginPage, SignUpPage } from "./pages/AuthPages";
import { CartPage, CheckoutPage } from "./pages/CartAndCheckoutPages";
import { GenieChatPage } from "./pages/GenieChatPage";
import { HomeDashboardPage } from "./pages/HomeDashboardPage";
import { LandingPage } from "./pages/LandingPage";
import { OrderHistoryPage, OrderTrackingPage } from "./pages/OrdersPages";
import {
  AddressesPage,
  GroupOrdersPage,
  McpSettingsPage,
  PreferencesPage,
  ProfilePage,
} from "./pages/ProfileSettingsPages";
import { RestaurantDetailPage } from "./pages/RestaurantDetailPage";
import { RestaurantsPage } from "./pages/RestaurantsPage";

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, authReady } = useAppStore();
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#FF6B35] border-t-transparent" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  const { darkMode, setUser, setAuthReady, setCartCount } = useAppStore();
  const hydratedRef = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (hydratedRef.current) {
      return;
    }
    hydratedRef.current = true;
    async function hydrate() {
      try {
        const res = await apiRequest<{ authenticated: boolean; user: AuthUser | null }>("/api/auth/session");
        if (res.authenticated && res.user) {
          setUser(res.user);
          const cart = await apiRequest<{ item_count: number }>("/api/cart").catch(() => null);
          if (cart) setCartCount(cart.item_count);
        } else {
          setUser(null, null);
        }
      } catch {
        setUser(null, null);
      } finally {
        setAuthReady(true);
      }
    }
    void hydrate();
  }, [setUser, setAuthReady, setCartCount]);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/home" element={<ProtectedRoute><HomeDashboardPage /></ProtectedRoute>} />
      <Route path="/chat" element={<ProtectedRoute><GenieChatPage /></ProtectedRoute>} />
      <Route path="/restaurants" element={<ProtectedRoute><RestaurantsPage /></ProtectedRoute>} />
      <Route path="/restaurants/:id" element={<ProtectedRoute><RestaurantDetailPage /></ProtectedRoute>} />
      <Route path="/restaurants/:id/menu" element={<ProtectedRoute><RestaurantDetailPage /></ProtectedRoute>} />
      <Route path="/cart" element={<ProtectedRoute><CartPage /></ProtectedRoute>} />
      <Route path="/checkout" element={<ProtectedRoute><CheckoutPage /></ProtectedRoute>} />
      <Route path="/orders" element={<ProtectedRoute><OrderHistoryPage /></ProtectedRoute>} />
      <Route path="/orders/:id/track" element={<ProtectedRoute><OrderTrackingPage /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      <Route path="/preferences" element={<ProtectedRoute><PreferencesPage /></ProtectedRoute>} />
      <Route path="/addresses" element={<ProtectedRoute><AddressesPage /></ProtectedRoute>} />
      <Route path="/settings/mcp" element={<ProtectedRoute><McpSettingsPage /></ProtectedRoute>} />
      <Route path="/group-orders" element={<ProtectedRoute><GroupOrdersPage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
