import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MessageCircle, Plus, Send } from "lucide-react";
import { api, errorMessage } from "@/services/api";
import { useDebounced } from "@/components/ui";
import { timeAgo } from "@/utils/format";
import type { ChatConversation, ChatMessage, ChatPerson } from "@/types";

/** Open the chat panel from anywhere (optionally straight into a conversation with one person). */
export const OPEN_CHAT_EVENT = "open-chat";
const roleLabel = (r: string) => (r === "admin" ? "Admin" : r === "employee" ? "Employee" : "Applicant");

/** The chat icon next to the bell. It opens a floating panel: conversations, a "new chat" picker, and the thread. */
export function ChatButton({ variant = "bar", collapsed = false }: { variant?: "bar" | "sidebar"; collapsed?: boolean }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ kind: "list" } | { kind: "new" } | { kind: "thread"; person: ChatPerson; id: number | null }>({ kind: "list" });
  const ref = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();

  const { data: count } = useQuery({
    queryKey: ["chat", "unread-count"],
    queryFn: async () => (await api.get<{ count: number }>("/chat/unread-count")).data.count,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    const show = () => { setOpen(true); setView({ kind: "list" }); };
    window.addEventListener(OPEN_CHAT_EVENT, show);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, show);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => { setOpen((v) => !v); setView({ kind: "list" }); void qc.invalidateQueries({ queryKey: ["chat"] }); }}
        aria-label={`Messages${count ? `, ${count} unread` : ""}`} aria-expanded={open}
        className={`relative flex size-10 items-center justify-center rounded-xl ${variant === "sidebar" ? "text-white/80 hover:bg-white/10 hover:text-white" : "text-slate-600 hover:bg-slate-100"}`}>
        <MessageCircle className="size-5" />
        {!!count && <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">{count > 99 ? "99+" : count}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Messages" className={`fixed z-50 flex h-[min(32rem,80vh)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl ${variant === "sidebar" ? `inset-x-2 bottom-20 sm:inset-x-auto sm:bottom-4 sm:w-[26rem] ${collapsed ? "sm:left-[96px]" : "sm:left-[17rem]"}` : "inset-x-2 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[26rem]"}`}>
          {view.kind === "list" && <ConversationList onNew={() => setView({ kind: "new" })} onOpen={(c) => setView({ kind: "thread", person: c.other, id: c.id })} />}
          {view.kind === "new" && <NewChat onBack={() => setView({ kind: "list" })} onPick={(p) => setView({ kind: "thread", person: p, id: null })} />}
          {view.kind === "thread" && <Thread key={view.person.user_id} person={view.person} initialId={view.id} onBack={() => setView({ kind: "list" })} />}
        </div>
      )}
    </div>
  );
}

function Header({ title, subtitle, onBack, action }: { title: string; subtitle?: string; onBack?: () => void; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-3">
      {onBack && <button type="button" onClick={onBack} aria-label="Back" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"><ArrowLeft className="size-4" /></button>}
      <div className="min-w-0 flex-1 px-1"><h2 className="truncate text-sm font-semibold text-slate-900">{title}</h2>{subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}</div>
      {action}
    </div>
  );
}

function ConversationList({ onNew, onOpen }: { onNew: () => void; onOpen: (c: ChatConversation) => void }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["chat", "conversations"], queryFn: async () => (await api.get<ChatConversation[]>("/chat/conversations")).data, refetchInterval: 15_000 });
  return (
    <>
      <Header title="Messages" action={<button type="button" onClick={onNew} className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-800"><Plus className="size-3.5" /> New chat</button>} />
      <div className="flex-1 overflow-y-auto">
        {isLoading ? <p className="p-6 text-center text-sm text-slate-500">Loading…</p>
          : error || !data ? <p className="p-6 text-center text-sm text-red-600">{errorMessage(error)}</p>
          : data.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No conversations yet. Start one with “New chat”.</p>
          : (
            <ul className="divide-y divide-slate-100">
              {data.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => onOpen(c)} className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 ${c.unread ? "bg-brand-50/50" : ""}`}>
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">{c.other.full_name.slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2"><span className={`truncate text-sm text-slate-900 ${c.unread ? "font-semibold" : "font-medium"}`}>{c.other.full_name}</span>{c.last_message_at && <span className="shrink-0 text-xs text-slate-500">{timeAgo(c.last_message_at)}</span>}</span>
                      <span className="block text-xs text-slate-500">{roleLabel(c.other.role)}</span>
                      <span className={`mt-0.5 block truncate text-sm ${c.unread ? "text-slate-900" : "text-slate-600"}`}>{c.last_message}</span>
                    </span>
                    {c.unread > 0 && <span className="mt-1 rounded-full bg-red-600 px-1.5 text-[10px] font-semibold leading-4 text-white" aria-label={`${c.unread} unread`}>{c.unread}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </>
  );
}

function NewChat({ onBack, onPick }: { onBack: () => void; onPick: (p: ChatPerson) => void }) {
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const { data, isLoading, error } = useQuery({ queryKey: ["chat", "contacts", search], queryFn: async () => (await api.get<ChatPerson[]>("/chat/contacts", { params: { search: search || undefined } })).data });
  return (
    <>
      <Header title="New chat" onBack={onBack} />
      <div className="border-b border-slate-100 p-3"><input aria-label="Search people" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" /></div>
      <div className="flex-1 overflow-y-auto">
        {isLoading ? <p className="p-6 text-center text-sm text-slate-500">Loading…</p>
          : error || !data ? <p className="p-6 text-center text-sm text-red-600">{errorMessage(error)}</p>
          : data.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">No one found.</p>
          : <ul className="divide-y divide-slate-100">{data.map((p) => (
            <li key={p.user_id}><button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700">{p.full_name.slice(0, 1).toUpperCase()}</span>
              <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-900">{p.full_name}</span><span className="block text-xs text-slate-500">{roleLabel(p.role)}{p.active === false && " · Account not active"}</span></span>
            </button></li>))}</ul>}
      </div>
    </>
  );
}

function Thread({ person, initialId, onBack }: { person: ChatPerson; initialId: number | null; onBack: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const info = useQuery({ queryKey: ["chat", "with", person.user_id], queryFn: async () => (await api.get<{ conversation_id: number | null; can_write: boolean; reason: string | null }>(`/chat/with/${person.user_id}`)).data });
  const convId = initialId ?? info.data?.conversation_id ?? null;
  const msgs = useQuery({
    enabled: convId != null,
    queryKey: ["chat", "messages", convId],
    queryFn: async () => (await api.get<ChatMessage[]>(`/chat/conversations/${convId}/messages`)).data,
    refetchInterval: 5_000,
  });
  const read = useMutation({ mutationFn: async () => api.post(`/chat/conversations/${convId}/read`), onSuccess: () => qc.invalidateQueries({ queryKey: ["chat", "unread-count"] }) });
  const lastId = msgs.data?.length ? msgs.data[msgs.data.length - 1].id : 0;
  useEffect(() => { if (convId != null && msgs.data?.some((m) => !m.mine)) read.mutate(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [convId, lastId]);
  useEffect(() => { bottom.current?.scrollIntoView?.({ block: "end" }); }, [lastId]);

  const send = useMutation({
    mutationFn: async (body: string) => (await api.post<ChatMessage>("/chat/messages", { recipient_id: person.user_id, body })).data,
    onSuccess: () => { setText(""); setError(null); void qc.invalidateQueries({ queryKey: ["chat"] }); },
    onError: (e) => setError(errorMessage(e)),
  });
  const canWrite = info.data ? info.data.can_write : true;
  const submit = () => { const body = text.trim(); if (body && !send.isPending) send.mutate(body); };

  return (
    <>
      <Header title={person.full_name} subtitle={roleLabel(person.role)} onBack={onBack} />
      <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50 p-3" aria-live="polite">
        {convId == null || msgs.isLoading ? <p className="p-6 text-center text-sm text-slate-500">{convId == null ? "No messages yet. Say hello." : "Loading…"}</p>
          : msgs.error ? <p className="p-6 text-center text-sm text-red-600">{errorMessage(msgs.error)}</p>
          : msgs.data?.map((m) => (
            <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "bg-brand-700 text-white" : "border border-slate-200 bg-white text-slate-900"}`}>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={`mt-1 text-[10px] ${m.mine ? "text-white/70" : "text-slate-500"}`}>{timeAgo(m.created_at)}</p>
              </div>
            </div>
          ))}
        <div ref={bottom} />
      </div>
      {!canWrite ? <p className="border-t border-slate-100 bg-white p-3 text-center text-xs text-slate-600">{info.data?.reason}</p> : (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="border-t border-slate-100 bg-white p-3">
          {error && <p role="alert" className="mb-2 text-xs text-red-600">{error}</p>}
          <div className="flex items-end gap-2">
            <textarea aria-label="Message" rows={1} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
              className="max-h-28 min-h-9 flex-1 resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            <button type="submit" aria-label="Send message" disabled={!text.trim() || send.isPending} className="flex size-9 items-center justify-center rounded-lg bg-brand-700 text-white hover:bg-brand-800 disabled:opacity-50"><Send className="size-4" /></button>
          </div>
        </form>
      )}
    </>
  );
}
