import { Mascot } from './Mascot';
import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { call } from './client';
import './seri.css';

type Inbox = 'chats' | 'matches' | 'opportunities';
type Mood = 'win' | 'happy' | 'oops' | 'news' | 'tip';
type Note = { text: string; mood: Mood; tab?: Inbox };
const events = new EventTarget();
export function say(text: string, mood: Mood = 'happy', tab?: Inbox) {
  events.dispatchEvent(new CustomEvent<Note>('say', { detail: { text, mood, tab } }));
}

export function Feni({ userId, onCounts, open }: {
  userId?: string; onCounts:(counts:Record<string,number>)=>void; open: (tab: Inbox) => void;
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
    const latest:Partial<Record<Inbox,string>>={};
    let pending=false;
    async function check() {
      if (document.hidden || !navigator.onLine) return;
      if (busy) {pending=true;return}
      busy=true;
      try {
        const data=await call<{owner:string;items:{tab:Inbox;text:string;created_at:string;total:number}[]}>('alerts',options);
        if(controller.signal.aborted||data.owner!==userId)return;
        onCounts(Object.fromEntries(data.items.map(item=>[item.tab,item.total])));
        for(const item of data.items){
          if(item.created_at>(latest[item.tab]??'') && !document.querySelector('dialog[open]'))say(item.text,'news',item.tab);
          if(item.created_at>(latest[item.tab]??''))latest[item.tab]=item.created_at;
        }
      } catch { /* Keep previous counts during a connection interruption. */ }
      finally {
        busy=false;
        if(pending&&!controller.signal.aborted){pending=false;void check()}
      }
    }
    window.addEventListener('baiseri-refresh',check,options);
    void check();
    const timer = setInterval(check, 30000);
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
      <div role="status"><strong>Feni</strong>{note.text}</div>
      {note.tab && <button onClick={() => { dismiss(); open(note.tab!); }}>Bekijk {note.tab === 'chats' ? 'gesprekken' : note.tab==='opportunities'?'verkoopkansen':'matches'}</button>}
      <button className="seri-close" aria-label="Sluit melding" onClick={dismiss}><X size={18}/></button>
    </div>}
    {dialog && <Mascot mood={note.mood}/>}
  </div>, dialog ?? document.body);
}
