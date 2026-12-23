import { useEffect, useState } from 'react';
import { RaffleAdminPanel, RafflePage } from './Kerstloting';
import { call } from './client';
import { drawRaffle } from './raffle-selection';
import { rafflePrizes, type RaffleAdminView, type RaffleAward, type RaffleCommand, type RaffleEntry, type RafflePosition, type RaffleStatus, type RaffleView } from './raffle';

import concepts from './kerstvoorwaarden-concept.txt?raw';

const positions: (RafflePosition | undefined)[] = [
  undefined,
  { count:0,business:false,avatar:false,cover:false,reason:'product' },
  { count:1,business:false,avatar:false,cover:false,reason:'qualified' },
  { count:2,business:true,avatar:true,cover:false,reason:'images' },
  { count:3,business:true,avatar:true,cover:true,reason:'qualified' },
  { count:0,business:false,avatar:false,cover:false,reason:'consent' },
];
const labels = ['Uitgelogd','Geen product','Particulier · 1 lot','Ondernemer · 2 loten','Ondernemer · 3 loten','Akkoord nodig'];
const entrants: RaffleEntry[] = Array.from({length:8},(_,i) => ({
  id:'TEST-'+String(i+1).padStart(2,'0'),count:1+i%3,business:i%3!==0,reason:'qualified',
  listing:null,avatar:i%3!==0,cover:i%3===2,
}));
function testTickets(entries: RaffleEntry[]) {
  return entries.flatMap(({id,count}) => Array.from({length:count},(_,i) => ({user_id:id,serial:i+1,ticket:id+'-LOT-'+(i+1)})));
}

export function RafflePreview() {
  const [permitted,setPermitted] = useState<boolean>();
  const [media,setMedia] = useState(false);
  const [admin,setAdmin] = useState(false);
  const [position,setPosition] = useState(0);
  const [phase,setPhase] = useState<RaffleStatus>('open');
  const [entries,setEntries] = useState(entrants);
  const [awards,setAwards] = useState<RaffleAward[]>([]);
  const [reserves,setReserves] = useState<string[]>([]);
  const [audit,setAudit] = useState<RaffleAdminView['audit']>([]);
  const [message,setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void call<{ allowed:boolean; mediaReady:boolean }>('raffle-preview',{signal:controller.signal})
      .then(value => { if (!controller.signal.aborted) {setPermitted(value.allowed);setMedia(value.mediaReady);} })
      .catch(() => { if (!controller.signal.aborted) setPermitted(false); });
    return () => controller.abort();
  },[]);
  if (permitted === undefined) return <main className="raffle-preview"><p role="status">Preview laden…</p></main>;
  if (!permitted) return <main className="raffle-preview"><h1>Preview niet beschikbaar</h1><a href="/">Naar SukuFeni</a></main>;
  const tickets = testTickets(entries);
  const person = position >= 2 && position <= 4 ? 'TEST-0'+(position-1) : '';
  const currentPosition = positions[position];
  const won = awards.find(award => award.ticket.startsWith(person+'-LOT-'));
  const positionView = currentPosition ? {
    ...currentPosition, ticketCodes: ['frozen','drawn','published'].includes(phase) ? tickets.filter(x=>x.user_id===person).map(x=>x.ticket) : undefined,
    result: phase==='published' ? won ? rafflePrizes[won.slot-1] : null : undefined,
  } : undefined;
  const view: RaffleView = {status:phase,terms:concepts,version:'concept 2026',position:positionView,mediaReady:media,
    awards:phase==='published'?awards:undefined};
  const data: RaffleAdminView = {status:phase,approved:false,admin:true,canDraw:phase==='frozen',canPublish:phase==='drawn',
    stats:{participants:entries.filter(x=>x.count>0).length,private:entries.filter(x=>!x.business&&x.count>0).length,
      business:entries.filter(x=>x.business&&x.count>0).length,tickets:tickets.length,exceptions:entries.filter(x=>!x.count).length},
    awards,audit,entries,more:false,reserveCount:reserves.length};
  async function act(command: RaffleCommand) {
    let report: string = command.op;
    switch (command.op) {
      case 'freeze': setPhase('frozen');report='Oefenloten vastgelegd';break;
      case 'draw': {
        if (data.stats.participants < 6) throw Error('Te weinig geldige testdeelnemers voor zes prijzen.');
        const steps = drawRaffle(tickets,6,2,size => Math.min(1,size-1));
        setAwards(steps.filter(x=>x.kind==='prize').map(x=>({slot:x.order,ticket:x.ticket,stage:'selected',contactedAt:null})));
        setReserves(steps.filter(x=>x.kind==='reserve').map(x=>x.ticket));
        setPhase('drawn');report='Oefenuitslag vastgelegd';break;
      }
      case 'publish': setPhase('published');report='Oefenuitslag zichtbaar';break;
      case 'review':
        setEntries(rows => rows.map(row => row.id!==command.id?row:command.review==='exclude'
          ? {...row,count:0,reason:'excluded'} : entrants.find(item=>item.id===row.id) ?? row));
        report=command.reason;break;
      case 'reconcile': report='Testloten herberekend';break;
      case 'contacted': case 'accepted': case 'issued': case 'received':
        setAwards(rows=>rows.map(row=>row.slot!==command.slot?row:{...row,stage:command.op}));
        report=command.reason;break;
      case 'promote':
        if (!reserves.length) throw Error('Er is geen testreserve over.');
        setAwards(rows=>rows.map(row=>row.slot!==command.slot?row:{...row,ticket:reserves[0],stage:'selected'}));
        setReserves(rows=>rows.slice(1)); report=command.reason; break;
    }
    setAudit(log=>[{action:command.op,reason:report,at:new Date().toISOString()},...log]);
  }
  const csv = 'data:text/csv;charset=utf-8,'+encodeURIComponent('lotcode,deelnemer,volgnummer\r\n'+tickets.map(x=>[x.ticket,x.user_id,x.serial].join(',')).join('\r\n'));
  return <main className="raffle-preview">
    <p className="slot-panel"><strong>Preview · fictieve gegevens</strong> Alle handelingen blijven in dit tabblad.</p>
    <div className="raffle-actions" aria-label="Previewweergave">
      <button className="secondary" aria-pressed={!admin} onClick={()=>setAdmin(false)}>Deelnemer</button>
      <button className="secondary" aria-pressed={admin} onClick={()=>setAdmin(true)}>Beheer</button>
    </div>
    <div className="raffle-actions">
      <label>Testaccount<select value={position} onChange={event=>setPosition(Number(event.target.value))}>
        {labels.map((label,i)=><option key={label} value={i}>{label}</option>)}
      </select></label>
      {phase==='open' && <button className="secondary" onClick={()=>setPhase('closed')}>Simuleer sluiting</button>}
      <button className="text-button" onClick={() => {
        setPhase('open');setEntries(entrants);setAwards([]);setReserves([]);setMessage('');setAudit([]);
      }}>Herstart preview</button>
    </div>
    {message && <p role="status" className="slot-panel">{message}</p>}
    {admin ? <RaffleAdminPanel data={data} act={act} exportTickets={csv} demo /> : <RafflePage view={view} demo
      signIn={()=>{setPosition(1);setMessage('Testaccount geopend.')}} sell={()=>{setPosition(2);setMessage('Testproduct gepubliceerd.');}}
      edit={()=>{setPosition(4);setMessage('Testomslag toegevoegd.');}} accept={async()=>{setPosition(2);setMessage('Testakkoord vastgelegd.');}} />}
  </main>;
}
