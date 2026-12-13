import { Mascot } from './Mascot';
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { call } from './client';
import './seri.css';

type Inbox = 'chats' | 'matches';
type Mood = 'win' | 'happy' | 'oops' | 'news' | 'tip';
type Note = { text: string; mood: Mood; tab?: Inbox };
const events = new EventTarget();
export function say(text: string, mood: Mood = 'happy', tab?: Inbox) {
  events.dispatchEvent(new CustomEvent<Note>('say', { detail: { text, mood, tab } }));
}

export function Seri({ userId, open }: {
  userId?: string; open: (tab: Inbox) => void;
}) {
  const [queue, setQueue] = useState<Note[]>([]);
  const note = queue[0];
  const dismiss = () => setQueue(q => q.slice(1));
  useEffect(() => {
    function receive(e: Event) {
      const next = (e as CustomEvent<Note>).detail;
      setQueue(q => {
        const rest = q.filter(n => n.mood !== 'tip' && n.text !== next.text);
        return next.tab ? [...rest, next] : [next, ...rest.filter(n => n.tab)];
      });
    }
    events.addEventListener('say', receive);
    return () => events.removeEventListener('say', receive);
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setQueue(q => q[0] === note ? q.slice(1) : q), 6500);
    return () => clearTimeout(timer);
  }, [note]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let busy = false;
    let chatKey = '', matchKey = '';
    async function check() {
      if (busy || document.hidden || !navigator.onLine || document.querySelector('dialog[open]')) return;
      busy = true;
      await Promise.allSettled([
        call<{id:string; created_at:string; unread:boolean; unread_offer:boolean}[]>('chat', options).then(rows => {
          if (options.signal.aborted) return;
          const latest = rows.find(r => r.unread);
          const key = latest ? latest.id + latest.created_at : '';
          if (latest && key !== chatKey) say(latest.unread_offer ? 'Er staat een bodupdate voor je klaar.' : 'Je hebt een ongelezen bericht.', 'news', 'chats');
          chatKey = key;
        }),
        call<{id:string; read_at:string|null}[]>('notifications', options).then(rows => {
          if (options.signal.aborted) return;
          const key = rows.find(r => !r.read_at)?.id ?? '';
          if (key && key !== matchKey) say('Gevonden! Een advertentie past bij je zoekvraag.', 'news', 'matches');
          matchKey = key;
        }),
      ]);
      busy = false;
    }
    void check();
    const timer = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [userId]);

  if (!note) return null;
  const dialog = note && !note.tab ? document.querySelector("dialog[open]:not(.seri-guide)") : null;
  return createPortal(<div className="seri" data-mood={note?.mood} key={note?.text}>
    {note?.mood === 'win' && <div className="seri-burst" aria-hidden="true">
      {Array.from({ length: 32 }, (_, i) => <i key={i} style={{
        '--dx': (-8 - (i*31)%80) + 'vw', '--dy': (-90 - (i*47)%230) + 'px',
        animationDelay: (i%6)*38 + 'ms',
      } as CSSProperties}/>)}
    </div>}
    {note && <div className="seri-msg">
      <div role="status"><strong>Seri</strong>{note.text}</div>
      {note.tab && <button onClick={() => { dismiss(); open(note.tab!); }}>Bekijk {note.tab === 'chats' ? 'gesprekken' : 'matches'}</button>}
      <button className="seri-close" aria-label="Sluit melding" onClick={dismiss}><X size={18}/></button>
    </div>}
    <Mascot mood={note.mood}/>
  </div>, dialog ?? document.body);
}
