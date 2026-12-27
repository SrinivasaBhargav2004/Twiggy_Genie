import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  Volume2,
  X,
  XCircle,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { CartPanel, type CartApiResponse } from "../components/CartPanel";
import { DietBadge, SpiceIndicator } from "../components/DietBadge";
import { Layout } from "../components/Layout";
import { TwiggyLogo } from "../components/Logo";
import { API_BASE_URL, apiRequest, getStoredToken } from "../lib/api";
import { useAppStore } from "../lib/store";

interface ToolTraceItem {
  toolName: string;
  label: string;
  status: "running" | "ok" | "error";
  durationMs?: number;
  summary?: string;
}

interface ChatCardPayload {
  restaurants?: Record<string, unknown>[];
  dishes?: Record<string, unknown>[];
  cart?: Record<string, unknown>;
  preview?: Record<string, unknown>;
  order?: Record<string, unknown>;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces?: ToolTraceItem[];
  cards?: ChatCardPayload;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SUGGESTED_PROMPTS = [
  "Find spicy vegetarian food under ₹300",
  "Show me Jain food near me",
  "Order my usual",
  "Find biryani under ₹400",
  "Suggest something that arrives in 20 minutes",
  "Find peanut-free desserts",
  "Recommend dinner for two",
];

function speakText(text: string, lang: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 400));
  utterance.lang = lang === "hi" || lang === "hinglish" ? "hi-IN" : lang === "te" || lang === "tenglish" ? "te-IN" : "en-IN";
  window.speechSynthesis.speak(utterance);
}

export function GenieChatPage() {
  const { user, setCartCount, pushToast } = useAppStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [language, setLanguage] = useState<"en" | "hi" | "hinglish" | "te" | "tenglish">(
    user?.profile.language ?? "en",
  );
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const speechSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

  const conversationsQuery = useQuery({
    queryKey: ["conversations"],
    queryFn: () =>
      apiRequest<{
        conversations: { id: string; title: string; updatedAt: string }[];
      }>("/api/conversations"),
  });

  const deleteConvMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/conversations/${id}`, { method: "DELETE" }),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      if (conversationId === id) {
        setConversationId(undefined);
        setMessages([]);
      }
    },
  });

  const addDishMutation = useMutation({
    mutationFn: (dishId: string) =>
      apiRequest<CartApiResponse>("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity: 1, operation: "add" }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["cart"], data);
      setCartCount(data.item_count);
      pushToast("Dish added to cart!", "success");
    },
    onError: (err: Error) => pushToast(err.message, "error"),
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const loadConversation = async (id: string) => {
    try {
      const res = await apiRequest<{
        conversation: {
          id: string;
          messages: {
            id: string;
            role: "user" | "assistant";
            content: string;
            metadataJson?: { toolTraces?: ToolTraceItem[]; cards?: ChatCardPayload } | null;
          }[];
        };
      }>(`/api/conversations/${id}`);
      setConversationId(res.conversation.id);
      setMessages(
        res.conversation.messages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            toolTraces: m.metadataJson?.toolTraces,
            cards: m.metadataJson?.cards,
          })),
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not load conversation.", "error");
    }
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || isStreaming) {
      return;
    }
    setInput("");
    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: "user", content: text },
      { id: assistantMsgId, role: "assistant", content: "", toolTraces: [] },
    ]);
    setIsStreaming(true);

    try {
      const token = getStoredToken();
      const response = await fetch(`${API_BASE_URL}/api/chat?stream=true`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          conversationId,
          message: text,
          language,
        }),
      });

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => null);
        const msg = errBody?.error?.message ?? `Request failed (${response.status})`;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId ? { ...m, content: msg } : m,
          ),
        );
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulatedText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const block of events) {
          const lines = block.split("\n");
          let eventName = "message";
          let dataLine = "";
          for (const line of lines) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            if (line.startsWith("data:")) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(dataLine);
          } catch {
            continue;
          }

          if (eventName === "conversation" && typeof payload.conversationId === "string") {
            setConversationId(payload.conversationId);
          } else if (eventName === "tool_start") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      toolTraces: [
                        ...(m.toolTraces ?? []),
                        {
                          toolName: String(payload.toolName ?? ""),
                          label: String(payload.label ?? ""),
                          status: "running",
                        },
                      ],
                    }
                  : m,
              ),
            );
          } else if (eventName === "tool_end") {
            const toolName = String(payload.toolName ?? "");
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantMsgId) return m;
                const traces = [...(m.toolTraces ?? [])];
                const idx = [...traces]
                  .reverse()
                  .findIndex((t) => t.toolName === toolName && t.status === "running");
                const targetIdx = idx === -1 ? -1 : traces.length - 1 - idx;
                if (targetIdx >= 0) {
                  traces[targetIdx] = {
                    ...traces[targetIdx],
                    status: payload.status === "error" ? "error" : "ok",
                    durationMs: Number(payload.durationMs ?? 0),
                    summary: String(payload.summary ?? ""),
                  };
                }
                return { ...m, toolTraces: traces };
              }),
            );
            queryClient.invalidateQueries({ queryKey: ["cart"] });
          } else if (eventName === "text_delta" && typeof payload.delta === "string") {
            accumulatedText += payload.delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: accumulatedText } : m,
              ),
            );
          } else if (eventName === "cards") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, cards: payload as ChatCardPayload }
                  : m,
              ),
            );
          } else if (eventName === "error") {
            const errMsg = String(payload.message ?? "Assistant error occurred.");
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: errMsg } : m,
              ),
            );
            pushToast(errMsg, "error");
          } else if (eventName === "done") {
            queryClient.invalidateQueries({ queryKey: ["conversations"] });
            queryClient.invalidateQueries({ queryKey: ["cart"] });
            if (ttsEnabled && accumulatedText) {
              speakText(accumulatedText, language);
            }
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error while contacting Genie.";
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsgId ? { ...m, content: msg } : m)),
      );
      pushToast(msg, "error");
    } finally {
      setIsStreaming(false);
    }
  };

  const toggleVoice = () => {
    if (!speechSupported) {
      pushToast("Voice input is not supported in this browser. Type your request instead.", "info");
      return;
    }
    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }
    const SpeechCtor = (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).SpeechRecognition ??
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechCtor) {
      pushToast("Speech recognition unavailable.", "info");
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang =
      language === "hi" || language === "hinglish"
        ? "hi-IN"
        : language === "te" || language === "tenglish"
          ? "te-IN"
          : "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setIsRecording(false);
      pushToast("Microphone access denied or speech capture failed.", "error");
    };
    recognition.onend = () => {
      setIsRecording(false);
    };
    recognitionRef.current = recognition;
    setIsRecording(true);
    recognition.start();
  };

  return (
    <Layout fullWidth>
      <div className="flex h-[calc(100vh-4rem)] overflow-hidden">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--surface-border)] bg-[var(--surface-card)] lg:flex">
          <div className="border-b border-[var(--surface-border)] p-4">
            <TwiggyLogo compact={false} />
            <button
              type="button"
              onClick={() => {
                setConversationId(undefined);
                setMessages([]);
              }}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6B35] py-2.5 text-sm font-bold text-white transition hover:bg-[#E85A26]"
            >
              <Plus className="h-4 w-4" />
              New chat
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-muted">
              Conversations
            </p>
            <div className="space-y-1">
              {(conversationsQuery.data?.conversations ?? []).length === 0 ? (
                <p className="px-2 text-xs text-muted">No conversations yet.</p>
              ) : (
                (conversationsQuery.data?.conversations ?? []).map((conv) => (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs transition ${
                      conversationId === conv.id
                        ? "bg-[#FF6B35]/12 font-semibold text-[#FF6B35]"
                        : "hover:bg-[var(--surface-elevated)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadConversation(conv.id)}
                      className="min-w-0 flex-1 truncate text-left"
                    >
                      {conv.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteConvMutation.mutate(conv.id)}
                      className="ml-1 hidden text-muted hover:text-red-500 group-hover:block"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-1 border-t border-[var(--surface-border)] p-3 text-xs font-medium">
            <Link to="/orders" className="flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-[var(--surface-elevated)]">
              <History className="h-4 w-4 text-muted" /> Previous Orders
            </Link>
            <Link to="/preferences" className="flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-[var(--surface-elevated)]">
              <ShieldCheck className="h-4 w-4 text-[#15803D]" /> Saved Preferences
            </Link>
            <Link to="/profile" className="flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-[var(--surface-elevated)]">
              <User className="h-4 w-4 text-muted" /> Profile
            </Link>
            <Link to="/settings/mcp" className="flex items-center gap-2 rounded-xl px-2.5 py-2 hover:bg-[var(--surface-elevated)]">
              <Settings className="h-4 w-4 text-[#FF6B35]" /> MCP Settings
            </Link>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#FF6B35]" />
              <span className="text-sm font-bold">Genie AI</span>
              <span className="hidden rounded-full bg-[#15803D]/12 px-2 py-0.5 text-[11px] font-semibold text-[#15803D] sm:inline">
                {user?.profile.diet.toUpperCase()}
                {user?.profile.allergens.length ? ` · No ${user.profile.allergens.join(", ")}` : ""}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as typeof language)}
                aria-label="Language"
                className="rounded-lg border border-[var(--surface-border)] bg-[var(--surface-bg)] px-2 py-1 text-xs font-medium outline-none"
              >
                <option value="en">English</option>
                <option value="hinglish">Hinglish</option>
                <option value="hi">Hindi</option>
                <option value="tenglish">Tenglish</option>
                <option value="te">Telugu</option>
              </select>
              <button
                type="button"
                onClick={() => setTtsEnabled((v) => !v)}
                className={`rounded-lg border p-1.5 ${
                  ttsEnabled
                    ? "border-[#FF6B35] bg-[#FF6B35]/12 text-[#FF6B35]"
                    : "border-[var(--surface-border)] text-muted"
                }`}
                title="Toggle voice readout"
              >
                <Volume2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--surface-border)] px-2.5 py-1 text-xs font-semibold xl:hidden"
              >
                <ShoppingBag className="h-3.5 w-3.5 text-[#FF6B35]" />
                Cart
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
            {messages.length === 0 ? (
              <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-8 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF6B35]/12 text-[#FF6B35]">
                  <Sparkles className="h-7 w-7" />
                </div>
                <h1 className="text-2xl font-extrabold tracking-tight">
                  What are you craving, {user?.fullName.split(" ")[0]}?
                </h1>
                <p className="mt-2 max-w-lg text-sm text-muted">
                  Ask in English, Hinglish, Hindi, Telugu, or Tenglish. Every tool call connects
                  through our live MCP server and enforces your safety preferences.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="surface-card rounded-full px-3.5 py-2 text-xs font-semibold transition hover:border-[#FF6B35] hover:text-[#FF6B35]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-5">
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  const expanded = Boolean(expandedTraces[msg.id]);
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          isUser
                            ? "bg-[#FF6B35] font-medium text-white"
                            : "surface-card"
                        }`}
                      >
                        {msg.content || (isStreaming ? (
                          <span className="inline-flex items-center gap-2 text-muted">
                            <Loader2 className="h-4 w-4 animate-spin text-[#FF6B35]" />
                            Thinking with MCP tools...
                          </span>
                        ) : null)}
                      </div>

                      {!isUser && msg.toolTraces && msg.toolTraces.length > 0 && (
                        <div className="mt-2 w-full max-w-[90%]">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTraces((prev) => ({
                                ...prev,
                                [msg.id]: !prev[msg.id],
                              }))
                            }
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--surface-border)] bg-[var(--surface-card)] px-3 py-1 text-[11px] font-semibold text-muted hover:text-[var(--text-primary)]"
                          >
                            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                            {msg.toolTraces.length} MCP tool step{msg.toolTraces.length === 1 ? "" : "s"}
                          </button>
                          {expanded && (
                            <div className="surface-elevated mt-1.5 space-y-1.5 rounded-xl p-2.5 text-xs">
                              {msg.toolTraces.map((trace, i) => (
                                <div key={`${msg.id}-t-${i}`} className="flex items-start gap-2">
                                  {trace.status === "running" && (
                                    <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[#FF6B35]" />
                                  )}
                                  {trace.status === "ok" && (
                                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                                  )}
                                  {trace.status === "error" && (
                                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="font-semibold">
                                      {trace.label}{" "}
                                      <span className="font-normal text-muted">
                                        ({trace.toolName}
                                        {trace.durationMs !== undefined ? ` · ${trace.durationMs}ms` : ""})
                                      </span>
                                    </p>
                                    {trace.summary && <p className="text-muted">{trace.summary}</p>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {!isUser && msg.cards?.dishes && msg.cards.dishes.length > 0 && (
                        <div className="mt-3 grid w-full max-w-[95%] gap-2.5 sm:grid-cols-2">
                          {msg.cards.dishes.slice(0, 4).map((dish) => {
                            const dishId = String(dish.id ?? "");
                            return (
                              <div key={dishId} className="surface-card flex items-center justify-between gap-3 rounded-xl p-3">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <DietBadge
                                      vegType={String(dish.veg_type ?? "veg")}
                                      jainFriendly={Boolean(dish.jain_friendly)}
                                    />
                                    <SpiceIndicator level={Number(dish.spice_level ?? 0)} />
                                  </div>
                                  <p className="mt-1 truncate text-xs font-bold">{String(dish.name ?? "")}</p>
                                  <p className="text-[11px] text-muted">
                                    ₹{Number(dish.price ?? 0)} · {Number(dish.eta_minutes ?? 0)}m · {String(dish.restaurant_name ?? "")}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => addDishMutation.mutate(dishId)}
                                  className="shrink-0 rounded-lg bg-[#FF6B35] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#E85A26]"
                                >
                                  Add
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {!isUser && msg.cards?.preview && (
                        <div className="mt-3 w-full max-w-[90%] rounded-2xl border border-[#FF6B35]/35 bg-[#FF6B35]/8 p-4 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#FF6B35]">Order Preview Ready</span>
                            <span className="inline-flex items-center gap-1 text-muted">
                              <Clock className="h-3 w-3" /> {Number(msg.cards.preview.eta_minutes ?? 0)} mins
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-extrabold">
                            Total payable: ₹{Number(msg.cards.preview.total ?? 0)}
                          </p>
                          <p className="mt-1 text-muted">
                            Reply <strong>“Yes”</strong> to confirm (orders above ₹2,000 require a second explicit approval).
                          </p>
                        </div>
                      )}

                      {!isUser && msg.cards?.order && Boolean(msg.cards.order.id) && (
                        <div className="mt-3 w-full max-w-[90%] rounded-2xl border border-[#15803D]/35 bg-[#15803D]/10 p-4 text-xs">
                          <p className="font-bold text-[#15803D]">
                            Order {String(msg.cards.order.order_number ?? "")} · {String(msg.cards.order.status ?? "")}
                          </p>
                          <button
                            type="button"
                            onClick={() => navigate(`/orders/${String(msg.cards?.order?.id)}/track`)}
                            className="mt-2 rounded-lg bg-[#15803D] px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Track Live Order
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          <div className="border-t border-[var(--surface-border)] bg-[var(--surface-card)] px-4 py-3 sm:px-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-bg)] p-1.5"
            >
              <button
                type="button"
                onClick={toggleVoice}
                aria-label="Voice input"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                  isRecording
                    ? "bg-red-500 text-white"
                    : "text-muted hover:bg-[var(--surface-elevated)] hover:text-[#FF6B35]"
                }`}
              >
                {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              {isRecording && (
                <div className="flex h-6 items-center gap-0.5 px-1">
                  {[0, 0.15, 0.3, 0.45].map((delay, i) => (
                    <span
                      key={i}
                      style={{ animationDelay: `${delay}s` }}
                      className="voice-bar h-4 w-1 rounded-full bg-red-500"
                    />
                  ))}
                </div>
              )}
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isStreaming}
                placeholder="Ask Genie: spicy veg under ₹300, no peanuts..."
                className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted"
              />
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#FF6B35] px-4 text-sm font-bold text-white transition hover:bg-[#E85A26] disabled:opacity-50"
              >
                {isStreaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </section>

        <aside className="hidden w-80 shrink-0 border-l border-[var(--surface-border)] bg-[var(--surface-card)] xl:block">
          <CartPanel />
        </aside>
      </div>

      <AnimatePresence>
        {mobileCartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-black/45 xl:hidden"
            onClick={() => setMobileCartOpen(false)}
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-80 max-w-[90vw] flex-col bg-[var(--surface-card)] shadow-2xl"
            >
              <div className="flex justify-end p-2">
                <button
                  type="button"
                  onClick={() => setMobileCartOpen(false)}
                  className="rounded-lg p-1.5 text-muted hover:bg-[var(--surface-elevated)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <CartPanel compact />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Layout>
  );
}
