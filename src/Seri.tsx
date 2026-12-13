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

const tips = [
  'Ik ben Seri! Bekijk wat mensen zoeken. Misschien heb jij het al in huis.',
  'Een foto bij daglicht laat de kleur van je spullen beter zien.',
  'Zet de maten erbij. Zo weten kopers meteen of het past.',
  'Goed bezig! Kijk eens welke spullen je al maanden niet gebruikt.',
  'Nog niks gevonden? Bewaar je zoekvraag en ik laat je weten als er een match is.',
];

function Mascot({ mood }: { mood: Mood }) {
  const smile = mood === 'win' || mood === 'happy';
  return <svg className="seri-face" viewBox="0 0 80 84" aria-hidden="true">
    <path d="M39 22C15 3 56 -7 51 12Q49 19 40 23" stroke="#dea333" strokeWidth="5" fill="none"/>
    <path d="M8 42Q8 36 14 32L34 17Q40 13 46 17L66 32Q72 36 72 42V65Q72 78 59 78H21Q8 78 8 65Z" fill="#12523d" stroke="#fffdf7" strokeWidth="3"/>
    <circle cx="40" cy="26" r="4" fill="#ffd369"/>
    <rect x="15" y="36" width="50" height="34" rx="16" fill="#e3fff1"/>
    <g fill="#104832" stroke="#104832" strokeLinecap="round" strokeWidth="3.5">
      {smile ? <path fill="none" d="M25 51q4-8 8 0m14 0q4-8 8 0"/> :
        <path d="M29 47v5m22-5v5" />}
      <path fill="none" d={mood === 'oops' ? 'M35 62q5-6 10 0' : 'M34 58q6 7 12 0'}/>
    </g>
    <path d="M21 57h5m28 0h5" stroke="#f4bd43" strokeWidth="4" strokeLinecap="round"/>
  </svg>;
}

export function Seri({ userId, home, open }: {
  userId?: string; home: boolean; open: (tab: Inbox) => void;
}) {
  const [queue, setQueue] = useState<Note[]>([]);
  const [tip, setTip] = useState(0);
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

  if (!note && !home) return null;
  const dialog = note && !note.tab ? document.querySelector("dialog[open]") : null;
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
    {note ? <Mascot mood={note.mood}/> : <button aria-label="Vraag Seri om een tip" onClick={() => {
      say(tips[tip], 'tip');
      setTip((tip+1)%tips.length);
    }}><Mascot mood="tip"/></button>}
  </div>, dialog ?? document.body);
}
