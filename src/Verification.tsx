import { useEffect, useState } from 'react';
import { call, errorText, post } from './client';
import { say } from './Feni';
import { Guide } from './Guide';

type Status = { email:boolean; phone:boolean; whatsapp:boolean };
export function Verification({email}:{email:string}) {
  const [status,setStatus] = useState<Status>();
  const [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    call<Status>('verification',{signal:controller.signal}).then(setStatus).catch(e => {
      if (!controller.signal.aborted) setError(errorText(e));
    });
    return () => controller.abort();
  },[]);
  if (!status) return error ? <p role="alert">Verificatie niet beschikbaar. {error}</p> : null;
  return <section className="slot-panel">
    <strong>Account bevestigen</strong>
    {status.email ? <small>✓ E-mailadres bevestigd · 50 extra plaatsen</small> :
      <Code channel="email" email={email} done={() => setStatus(s => s && {...s,email:true})}/>}
    {status.phone ? <small>✓ WhatsApp-nummer bevestigd</small> : status.whatsapp &&
      <Code channel="whatsapp" email={email} done={() => setStatus(s => s && {...s,phone:true})}/>}
  </section>;
}

export function EmailConfirmation({ email, reason, done }: { email: string; reason: 'verkopen' | 'delen'; done: () => void }) {
  return <section className="slot-panel" data-guide="email-confirmation" aria-label="E-mailadres bevestigen">
    <Guide screen="email-confirmation" />
    <strong>Bevestig je e-mailadres</strong>
    <p>{reason==='delen' ? 'Bevestig je e-mailadres om je eigen profiel of winkel te delen.' : 'Bevestig je e-mailadres om je advertentie online te plaatsen.'}</p>
    <Code channel="email" email={email} done={done} />
  </section>;
}

function Code({channel,email,done}:{channel:'email'|'whatsapp';email:string;done:()=>void}) {
  const [phone,setPhone] = useState('+597');
  const [code,setCode] = useState('');
  const [sent,setSent] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [wait,setWait] = useState(0);
  const mail = channel==='email';
  useEffect(() => {
    if (!wait) return;
    const timer=setTimeout(() => setWait(wait-1),1000);
    return () => clearTimeout(timer);
  },[wait]);
  async function submit(operation:'send'|'check') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result=await call<{verified?:boolean;sent?:boolean}>('verification',
        post({channel,operation,phone:mail?undefined:phone,code:operation==='check'?code:undefined}));
      if (result.verified) {
        done();
        if (mail) window.dispatchEvent(new Event('sukufeni:email-confirmed'));
        say(mail?'E-mailadres bevestigd! Je hebt 50 extra plaatsen.':'Je WhatsApp-nummer is bevestigd.','win');
      } else if (result.sent) {
        setSent(true);
        setCode('');
        setWait(60);
      }
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }
  return <form className="verify-contact" onSubmit={e=>{e.preventDefault();void submit(sent?'check':'send');}}>
    {mail ? <small>We sturen een bevestigingscode naar {email}.</small> :
      <label>WhatsApp-nummer in Suriname<input type="tel" autoComplete="tel" required disabled={busy||sent}
        value={phone} onChange={e=>setPhone(e.target.value)}/></label>}
    {sent && <>
      <label>Code uit je {mail?'e-mail':'WhatsApp-bericht'}
        <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4,10}" required
          maxLength={10} value={code} onChange={e=>setCode(e.target.value.trim())}/>
      </label>
      <small>Deel deze code met niemand.{mail?' Geen bericht? Kijk ook bij spam.':''}</small>
    </>}
    {error && <p role="alert" className="error">{error}</p>}
    <button className={sent?'primary':'secondary'} disabled={busy||(!sent && wait>0)}>
      {busy?'Even wachten…':sent?'Code bevestigen':wait?'Wacht '+wait+' s':mail?'Stuur code per e-mail':'Stuur code via WhatsApp'}
    </button>
    {sent && <button type="button" className="text-button" disabled={busy||wait>0} onClick={()=>submit('send')}>
      Nieuwe code aanvragen{wait?' ('+wait+' s)':''}
    </button>}
    {sent && !mail && <button type="button" className="text-button" disabled={busy} onClick={()=>{setSent(false);setCode('');setError('');}}>Nummer wijzigen</button>}
  </form>;
}
