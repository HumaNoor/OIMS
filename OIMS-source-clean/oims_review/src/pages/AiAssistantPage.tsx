import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  Database,
  MessageSquarePlus,
  Send,
  Trash2,
} from "lucide-react";
import { aiApi } from "@/services/endpoints";
import { getApiErrorMessage } from "@/services/apiClient";
import type { ChatMessageDto } from "@/types";
import { formatDateTime } from "@/utils/format";

const SAMPLE_QUESTIONS = [
  "How many products are currently available?",
  "Which products have low stock or need restocking?",
  "What are today's total orders and revenue?",
  "Which products are selling the most?",
  "What is our total inventory value?",
  "Show pending orders.",
  "Which customers place the most orders?",
  "Compare this month's revenue with last month.",
];

export function AiAssistantPage() {
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [input, setInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const conversationsQuery = useQuery({
    queryKey: ["ai", "conversations"],
    queryFn: aiApi.listConversations,
  });

  const detailQuery = useQuery({
    queryKey: ["ai", "conversation", activeConvId],
    queryFn: () => aiApi.getConversation(activeConvId!),
    enabled: Boolean(activeConvId),
  });

  useEffect(() => {
    if (detailQuery.data?.messages) {
      setMessages(detailQuery.data.messages);
    }
  }, [detailQuery.data]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const chatMutation = useMutation({
    mutationFn: (text: string) =>
      aiApi.chat({ conversationId: activeConvId, message: text }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setActiveConvId(res.conversationId);
      setMessages((prev) => [...prev, res.message]);
      queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
    },
    onError: (err) => {
      setErrorMsg(getApiErrorMessage(err, "AI Assistant request failed"));
    },
  });

  const deleteConvMutation = useMutation({
    mutationFn: (id: string) => aiApi.deleteConversation(id),
    onSuccess: (_, id) => {
      if (activeConvId === id) {
        setActiveConvId(undefined);
        setMessages([]);
      }
      queryClient.invalidateQueries({ queryKey: ["ai", "conversations"] });
    },
  });

  const handleSend = (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || chatMutation.isPending) return;
    setErrorMsg(null);
    if (!promptText) setInput("");

    setMessages((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}`,
        conversationId: activeConvId ?? "pending",
        role: "user",
        content: text,
        toolCalls: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    chatMutation.mutate(text);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">OIMS AI Assistant</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Role-enforced, database-connected AI business analyst powered by live
          PostgreSQL queries
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[calc(100vh-190px)] min-h-[520px]">
        {/* Conversation Sidebar */}
        <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-slate-200">
            <button
              type="button"
              onClick={() => {
                setActiveConvId(undefined);
                setMessages([]);
                setErrorMsg(null);
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              <MessageSquarePlus className="w-4 h-4" />
              New Conversation
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {!conversationsQuery.data?.length ? (
              <p className="p-4 text-xs text-slate-400 text-center">
                No saved conversations yet.
              </p>
            ) : (
              conversationsQuery.data.map((c) => (
                <div
                  key={c.id}
                  className={`p-3 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-slate-50 ${
                    activeConvId === c.id ? "bg-indigo-50/70" : ""
                  }`}
                  onClick={() => setActiveConvId(c.id)}
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 truncate">{c.title}</p>
                    <p className="text-[10px] text-slate-400">
                      {formatDateTime(c.updatedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConvMutation.mutate(c.id);
                    }}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Chat Workspace */}
        <div className="lg:col-span-9 bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50">
            {messages.length === 0 && (
              <div className="max-w-2xl mx-auto space-y-4 pt-6">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-md">
                    <Bot className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Ask OIMS AI Assistant
                  </h2>
                  <p className="text-xs text-slate-500">
                    Every query executes verified, permission-scoped database tools
                    against your live Neon PostgreSQL instance.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SAMPLE_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSend(q)}
                      className="text-left p-3 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-xs text-slate-700 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[82%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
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
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {m.toolCalls.map((tc, i) => (
                        <span
                          key={`${tc.tool}-${i}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/75 text-[11px] text-slate-700"
                        >
                          <Database className="w-3 h-3 text-indigo-600" />
                          {tc.tool}: {tc.summary}
                        </span>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {chatMutation.isPending && (
              <div className="text-xs text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-2.5 w-fit">
                Executing database queries &amp; generating analysis...
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-4 bg-white border-t border-slate-200 flex items-center gap-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a business question about orders, stock, customers, or revenue..."
              className="flex-1 px-4 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              disabled={chatMutation.isPending}
            />
            <button
              type="submit"
              disabled={!input.trim() || chatMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-40"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
