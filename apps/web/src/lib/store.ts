import { create } from "zustand";
import { setStoredToken } from "./api";

export interface UserProfileData {
  city: string;
  deliveryAddress: string;
  lat: number;
  lng: number;
  diet: "veg" | "nonveg" | "jain" | "eggetarian";
  allergens: string[];
  defaultBudgetPaise: number | null;
  preferredCuisines: string[];
  language: "en" | "hi" | "hinglish" | "te" | "tenglish";
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  isEvalUser: boolean;
  profile: UserProfileData;
}

export interface ToastItem {
  id: string;
  title: string;
  tone: "success" | "error" | "info";
}

interface AppState {
  user: AuthUser | null;
  authReady: boolean;
  darkMode: boolean;
  cartCount: number;
  toasts: ToastItem[];
  setUser: (user: AuthUser | null, token?: string | null) => void;
  setAuthReady: (ready: boolean) => void;
  toggleDarkMode: () => void;
  setCartCount: (count: number) => void;
  pushToast: (title: string, tone?: ToastItem["tone"]) => void;
  dismissToast: (id: string) => void;
}

function readInitialDarkMode(): boolean {
  try {
    return localStorage.getItem("twiggy_theme") === "dark";
  } catch {
    return false;
  }
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  authReady: false,
  darkMode: readInitialDarkMode(),
  cartCount: 0,
  toasts: [],
  setUser: (user, token) => {
    if (token !== undefined) {
      setStoredToken(token);
    }
    set({ user });
  },
  setAuthReady: (ready) => set({ authReady: ready }),
  toggleDarkMode: () =>
    set((state) => {
      const next = !state.darkMode;
      try {
        localStorage.setItem("twiggy_theme", next ? "dark" : "light");
      } catch {
        return { darkMode: next };
      }
      document.documentElement.classList.toggle("dark", next);
      return { darkMode: next };
    }),
  setCartCount: (count) => set({ cartCount: count }),
  pushToast: (title, tone = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, title, tone }],
    }));
    window.setTimeout(() => {
      set((state) => ({
        toasts: state.toasts.filter((toast) => toast.id !== id),
      }));
    }, 3600);
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));
