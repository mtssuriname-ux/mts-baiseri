import { LogOut, Pencil, ShieldCheck, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useT } from './Locale';
import { CopyAction, EditableCopy } from './SiteCopyEditor';

export function ProfileQuickMenu({ signedIn, active, count, signingOut, view, edit, manage, logout }: {
  signedIn: boolean; active: boolean; count: number; signingOut: boolean;
  view: () => void; edit: () => void; manage?: () => void; logout: () => void;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const visible = open && signedIn;

  useEffect(() => {
    if (!visible) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [visible]);

  function choose(action: () => void) {
    setOpen(false);
    trigger.current?.focus();
    action();
  }

  const copyId = signedIn ? 'header-profile' : 'header-sign-in';
  return <div className="profile-quick-menu" ref={group}
    onBlur={event => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (!visible || event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    }}>
    <CopyAction ref={trigger} copyId={copyId} editWhole className="top-profile" type="button"
      onClick={() => signedIn ? setOpen(value => !value) : view()}
      aria-current={!signedIn && active ? 'page' : undefined}
      aria-busy={signingOut || undefined} aria-expanded={signedIn ? visible : undefined} aria-controls={signedIn ? id : undefined}
      labelSuffix={signedIn && count ? ', ' + count : ''}>
      <UserRound aria-hidden /><EditableCopy id={copyId} insideAction />
      {signedIn && count > 0 && <b className="profile-count top-profile-count" aria-hidden="true">{count > 99 ? '99+' : count}</b>}
    </CopyAction>
    {signedIn && <div id={id} className="profile-quick-options" hidden={!visible}>
      <button type="button" aria-current={active ? 'page' : undefined} onClick={() => choose(view)}>
        <UserRound aria-hidden />{t('Profiel bekijken')}
      </button>
      {manage && <button type="button" onClick={() => choose(manage)}><ShieldCheck aria-hidden />{t('Beheerdashboard')}</button>}
      <CopyAction copyId="profile-edit" type="button" onClick={() => choose(edit)}>
        <Pencil aria-hidden /><EditableCopy id="profile-edit" insideAction />
      </CopyAction>
      <CopyAction copyId="profile-logout" type="button" disabled={signingOut} onClick={() => choose(logout)}>
        <LogOut aria-hidden /><EditableCopy id="profile-logout" insideAction />
      </CopyAction>
    </div>}
  </div>;
}
