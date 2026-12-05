import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircle } from 'lucide-react';
import { call, errorText, post } from './client';

type Message = { id: string; body: string; mine: boolean; read_at: string | null; created_at: string };
type Thread = { id: string | null; title: string; status: string; messages: Message[] };
export type Conversation = { id: string; title: string; unread: boolean };

export function Chat({ conversationId, listingId }: { conversationId?: string; listingId?: string }) {
  const [thread, setThread] = useState<Thread>();
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const retry = useRef<{ body: string; id: string } | null>(null);
  const messages = useRef<HTMLOListElement>(null);
  const id = thread?.id ?? conversationId;

  useEffect(() => {
    const controller = new AbortController();
    const params: Record<string, string> = id ? { id } : { listingId: listingId! };
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const next = await call<Thread>('chat', { signal: controller.signal }, params);
        if (controller.signal.aborted) return;
        setThread(next);
        setError('');
        const unread = next.messages.filter(message => !message.mine && !message.read_at);
        if (next.id && unread.length && document.visibilityState === 'visible') {
          await call('chat', { ...post({ action: 'read', ids: unread.map(message => message.id) }), signal: controller.signal }, { id: next.id });
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(errorText(error));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, listingId, refresh]);

  const lastMessage = thread?.messages.at(-1)?.id;
  useEffect(() => {
    const list = messages.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastMessage]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text || sending) return;
    const messageId = retry.current?.body === text ? retry.current.id : crypto.randomUUID();
    retry.current = { body: text, id: messageId };
    setError('');
    setSending(true);
    try {
      const result = await call<{ id: string }>('chat', post({ listingId, body: text, messageId }), id ? { id } : {});
      setThread(current => current && { ...current, id: result.id });
      setBody('');
      retry.current = null;
      setRefresh(value => value + 1);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setSending(false);
    }
  }

  return <section className="chat" aria-label="Gesprek">
    <h2>{thread?.title ?? 'Berichten'}</h2>
    {error && <p className="error" role="alert">{error}</p>}
    {!thread && !error && <p role="status">Gesprek laden…</p>}
    {thread && <>
      {thread.messages.length === 0 && <p>Stel je vraag over deze advertentie.</p>}
      <ol className="chat-messages" ref={messages} aria-label="Berichten">
        {thread.messages.map(message => <li className={message.mine ? 'chat-own' : ''} key={message.id}>
          <small>{message.mine ? 'Jij' : 'Ander'} · {new Date(message.created_at).toLocaleString('nl-SR', { dateStyle: 'short', timeStyle: 'short' })}</small>
          <p>{message.body}</p>
        </li>)}
      </ol>
      {thread.status === 'removed' ? <p>Deze advertentie is verwijderd.</p> :
        <form onSubmit={send}>
          <label>Bericht<textarea rows={3} value={body} maxLength={2000} disabled={sending}
            onChange={event => setBody(event.target.value)} /></label>
          <button className="primary" disabled={sending || !body.trim()}>{sending ? 'Versturen…' : 'Verstuur bericht'}</button>
        </form>}
    </>}
  </section>;
}

export function ChatInbox({ open }: { open: (id: string) => void }) {
  const [threads, setThreads] = useState<Conversation[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await call<Conversation[]>('chat', { signal: controller.signal });
        if (!controller.signal.aborted) { setThreads(result); setError(''); }
      } catch (error) {
        if (!controller.signal.aborted) setError(errorText(error));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 10000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);

  return <section aria-label="Gesprekken">
    <h2>Berichten</h2>
    {error && <p className="error" role="alert">{error}</p>}
    {!threads && !error && <p role="status">Berichten laden…</p>}
    {threads?.length === 0 && <p>Je hebt nog geen gesprekken.</p>}
    {!!threads?.length && <ul className="listing-list">{threads.map(thread => <li key={thread.id}>
      <button className="match-notice chat-notice" onClick={() => open(thread.id)}>
        <MessageCircle aria-hidden />
        <span><strong>{thread.unread ? 'Nieuw bericht' : 'Gesprek'}</strong><span>{thread.title}</span>
          {thread.unread && <span className="unread">Ongelezen</span>}
        </span>
      </button>
    </li>)}</ul>}
  </section>;
}
