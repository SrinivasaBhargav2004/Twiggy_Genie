import { type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, Sparkles, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAppStore } from "../lib/store";
import { Navbar } from "./Navbar";

export function Layout({
  children,
  fullWidth = false,
}: {
  children: ReactNode;
  fullWidth?: boolean;
}) {
  const { user, toasts, dismissToast } = useAppStore();
  const location = useLocation();
  const showFloatingGenie = Boolean(user) && location.pathname !== "/chat";

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className={fullWidth ? "flex-1" : "mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6"}>
        {children}
      </main>

      {showFloatingGenie && (
        <Link
          to="/chat"
          className="fixed right-5 bottom-5 z-30 inline-flex items-center gap-2 rounded-full bg-[#FF6B35] px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:scale-105 hover:bg-[#E85A26]"
        >
          <Sparkles className="h-4 w-4" />
          Ask Genie
        </Link>
      )}

      <div className="pointer-events-none fixed right-4 bottom-20 z-50 flex flex-col gap-2">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              className="surface-card pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium shadow-xl"
            >
              {toast.tone === "success" && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" />}
              {toast.tone === "error" && <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />}
              {toast.tone === "info" && <Info className="h-4 w-4 shrink-0 text-[#FF6B35]" />}
              <span className="flex-1">{toast.title}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-muted hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
