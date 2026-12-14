import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Database,
  MessageSquarePlus,
  Send,
  Sparkles,
  X,
  Minimize2,
  AlertTriangle,
} from "lucide-react";
import { aiApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import type { ChatMessageDto } from "@/types";

const QUICK_PROMPTS = [
  "Which products have low stock?",
  "What is our total inventory value?",
  "Show pending orders.",
  "Compare this month's revenue with last month.",
];

export function FloatingAiAssistant() {
  const [open, setOpen] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState("");
  const [localMessages, setLocalMessages] = useState<ChatMessageDto[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const queryClient = useQueryClient();

  const convDetailQuery = useQuery({
    queryKey: ["ai", "conversation", activeConvId],
    queryFn: () => aiApi.getConversation(activeConvId!),
    enabled: open && Boolean(activeConvId),
  });

  useEffect(() => {
    if (convDetailQuery.data?.messages) {
      setLocalMessages(convDetailQuery.data.messages);
    }
  }, [convDetailQuery.data]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [localMessages, open]);

  const chatMutation = useMutation({
    mutationFn: (message: string) =>
      aiApi.chat({ conversationId: activeConvId, message }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setActiveConvId(res.conversationId);
      setLocalMessages((prev) => [...prev, res.message]);
      queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
    },
    onError: (err) => {
      setErrorMsg(getApiErrorMessage(err, "Failed to reach OIMS AI Assistant"));
    },
  });

  const handleSend = (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || chatMutation.isPending) return;
    setErrorMsg(null);
    if (!text) setInput("");

    const optimisticUserMsg: ChatMessageDto = {
      id: `temp-${Date.now()}`,
      conversationId: activeConvId ?? "pending",
      role: "user",
      content: msg,
      toolCalls: null,
      createdAt: new Date().toISOString(),
    };
    setLocalMessages((prev) => [...prev, optimisticUserMsg]);
    chatMutation.mutate(msg);
  };

  const handleNewChat = () => {
    setActiveConvId(undefined);
    setLocalMessages([]);
    setErrorMsg(null);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-900 text-white shadow-xl hover:shadow-2xl border border-indigo-500/30 transition-all cursor-pointer"
          aria-label="Open OIMS AI Assistant"
        >
          <div className="w-7 h-7 rounded-full bg-indigo-500/30 flex items-center justify-center">
            <Bot className="w-4 h-4 text-indigo-200" />
          </div>
          <span className="text-sm font-medium pr-1">OIMS AI Assistant</span>
        </button>
      ) : (
        <div className="w-[360px] sm:w-[410px] h-[540px] max-h-[82vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-slate-900 to-indigo-950 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-indigo-200" />
              </div>
              <div>
                <h4 className="text-sm font-semibold leading-tight">
                  OIMS AI Assistant
                </h4>
                <p className="text-[11px] text-indigo-200/80">
                  Live PostgreSQL Business Intelligence
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleNewChat}
                title="New conversation"
                className="p-1.5 rounded-md text-indigo-200 hover:text-white hover:bg-white/10"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Minimize"
                className="p-1.5 rounded-md text-indigo-200 hover:text-white hover:bg-white/10"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close"
                className="p-1.5 rounded-md text-indigo-200 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50"
          >
            {localMessages.length === 0 && (
              <div className="space-y-3 pt-2">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-slate-600 leading-relaxed">
                  Ask me about live inventory levels, low-stock alerts, today&apos;s
                  orders, revenue trends, top-selling products, or customer metrics.
                </div>
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider px-1">
                    Suggested queries
                  </p>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSend(q)}
                      className="w-full text-left px-3 py-2 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-xs text-slate-700 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {localMessages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-indigo-600 text-white"
                      : "bg-white border border-slate-200 text-slate-800 shadow-2xs"
                  }`}
                >
                  {m.content}
                </div>
                {m.role === "assistant" &&
                  Array.isArray(m.toolCalls) &&
                  m.toolCalls.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1 max-w-[90%]">
                      {m.toolCalls.map((tc, idx) => (
                        <span
                          key={`${tc.tool}-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200/70 text-[10px] text-slate-600"
                          title={tc.summary}
                        >
                          <Database className="w-2.5 h-2.5 text-indigo-600" />
                          {tc.tool}
                        </span>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {chatMutation.isPending && (
              <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2 w-fit">
                <span className="flex gap-1">
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" />
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce [animation-delay:240ms]" />
                </span>
                Querying database &amp; synthesizing...
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about stock, orders, revenue..."
              className="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              disabled={chatMutation.isPending}
            />
            <button
              type="submit"
              disabled={!input.trim() || chatMutation.isPending}
              className="p-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
