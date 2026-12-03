'use client';

import { Check, SendHorizontal, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { RichText } from '@/components/RichText';
import { Button, Notice, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useFetch } from '@/lib/hooks';
import type { ChatMessage, Proposal } from '@/lib/types';

const SUGGESTIONS = [
  'How did my week go?',
  'Make my workouts shorter',
  'Which exercises should I add weight to?',
  'I have a sore knee, adjust my plan',
];

export default function CoachPage() {
  const history = useFetch<ChatMessage[]>('/agent/messages');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyProposal, setBusyProposal] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (history.data) setMessages(history.data);
  }, [history.data]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  async function send(content: string) {
    const msg = content.trim();
    if (!msg || sending) return;
    setError(null);
    setText('');
    setSending(true);
    setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: 'user', content: msg, createdAt: new Date().toISOString(), proposals: [] }]);
    try {
      const res = await api<{ message: ChatMessage }>('/agent/chat', { body: { message: msg } });
      setMessages((m) => [...m, res.message]);
    } catch (e) {
      setError((e as Error).message);
    }
    setSending(false);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(text);
  }

  async function decide(messageId: string, p: Proposal, action: 'apply' | 'dismiss') {
    setBusyProposal(p.id);
    setError(null);
    try {
      const updated = await api<Proposal>(`/agent/proposals/${p.id}/${action}`, { method: 'POST' });
      setMessages((all) => all.map((m) => (m.id === messageId ? { ...m, proposals: m.proposals.map((x) => (x.id === p.id ? updated : x)) } : m)));
    } catch (e) {
      setError((e as Error).message);
    }
    setBusyProposal(null);
  }

  async function clearChat() {
    try {
      await api('/agent/messages', { method: 'DELETE' });
      setMessages([]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const empty = messages.length === 0 && !history.loading;

  return (
    <div className="flex h-[calc(100dvh-10.5rem)] flex-col lg:h-[calc(100dvh-5rem)]">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">Coach</h1>
          <p className="mt-1 text-muted">Ask about your training. Changes to your plan always need your OK.</p>
        </div>
        {messages.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clearChat} icon={<Trash2 className="h-4 w-4" aria-hidden />}>
            Clear
          </Button>
        )}
      </div>

      <div className="-mx-1 flex-1 space-y-4 overflow-y-auto px-1 pb-2" aria-live="polite">
        {history.loading && <Spinner />}
        {history.error && <Notice>{history.error}</Notice>}

        {empty && (
          <div className="rounded-3xl bg-surface p-6 ring-1 ring-line/50">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-primary-soft text-primary"><Sparkles className="h-5 w-5" aria-hidden /></span>
            <h2 className="mt-4 text-xl font-semibold">Your coach knows your plan and history</h2>
            <p className="mt-1 text-muted">Try one of these, or ask anything.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="rounded-full bg-soft px-4 py-2.5 text-left text-[15px] font-medium hover:bg-line/70">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[88%] space-y-3 sm:max-w-[80%]')}>
              <div className={cn('rounded-3xl px-4 py-3 leading-relaxed', m.role === 'user' ? 'rounded-br-lg bg-primary text-on-primary' : 'rounded-bl-lg bg-surface ring-1 ring-line/50')}>
                {m.role === 'user' ? <p className="whitespace-pre-wrap">{m.content}</p> : <RichText text={m.content} />}
              </div>
              {m.proposals.map((p) => (
                <div key={p.id} className="rounded-3xl bg-primary-soft p-4 ring-1 ring-primary/30">
                  <p className="font-semibold">{p.summary}</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] marker:text-muted">
                    {p.lines.map((l, i) => <li key={i}>{l}</li>)}
                  </ul>
                  {p.status === 'pending' ? (
                    <div className="mt-4 flex gap-2">
                      <Button size="sm" loading={busyProposal === p.id} onClick={() => decide(m.id, p, 'apply')}>Apply changes</Button>
                      <Button size="sm" variant="secondary" disabled={busyProposal === p.id} onClick={() => decide(m.id, p, 'dismiss')}>Not now</Button>
                    </div>
                  ) : (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted">
                      {p.status === 'applied' && <Check className="h-4 w-4 text-primary" aria-hidden />}
                      {p.status === 'applied' ? 'Applied to your plan' : 'Dismissed'}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start" role="status" aria-label="Coach is typing">
            <div className="flex gap-1.5 rounded-3xl rounded-bl-lg bg-surface px-5 py-4 ring-1 ring-line/50">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2 w-2 animate-blink rounded-full bg-muted" style={{ animationDelay: `${i * 0.2}s` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && <div className="mb-2"><Notice>{error}</Notice></div>}

      <form onSubmit={onSubmit} className="flex items-end gap-2 pt-2">
        <label className="min-w-0 flex-1">
          <span className="sr-only">Message your coach</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(text);
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder="Ask your coach"
            className="max-h-32 min-h-12 w-full resize-none rounded-2xl bg-surface px-4 py-3 text-base ring-1 ring-line focus:ring-primary"
          />
        </label>
        <Button type="submit" size="lg" variant={text.trim() ? 'primary' : 'secondary'} className="h-12 w-12 px-0" disabled={!text.trim() || sending} aria-label="Send message">
          <SendHorizontal className="h-5 w-5" aria-hidden />
        </Button>
      </form>
    </div>
  );
}
