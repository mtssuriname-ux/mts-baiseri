import { Pencil, X } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Guide } from './Guide';
import { useLanguage, useT } from './Locale';
import { call, errorText, post } from './client';
import { isCopyKey, siteCopy, type CopyKey, type CopyLocale, type CopyOverride, type CopyStyle } from './siteCopy';

type Selection = { key: CopyKey; locale: CopyLocale; fallback: string };
const languages: Record<CopyLocale, string> = { nl: 'Nederlands', en: 'English', srn: 'Sranantongo' };
const styles: Record<CopyStyle, string> = { default: 'Standaard', bold: 'Vet', italic: 'Cursief', 'bold-italic': 'Vet cursief', serif: 'Met schreef', monospace: 'Monospace' };
const choiceLocation: Partial<Record<CopyKey, string>> = {
  'nav-search': 'navigatie', 'search-title': 'kop', 'nav-messages': 'navigatie', 'messages-title': 'kop',
  'catalog-businesses': 'tabblad', 'business-directory-title': 'kop', 'store-message': 'winkel', 'listing-contact': 'advertentie',
};

const context = createContext<{
  active: boolean; allowed: boolean; rows: CopyOverride[];
  toggle: () => void; edit: (selection: Selection) => void;
} | null>(null);

function textStyle(fontSize: number | null, style: CopyStyle): CSSProperties {
  return {
    fontSize: fontSize === null ? undefined : fontSize + 'px',
    fontFamily: style === 'serif' ? 'Georgia, serif' : style === 'monospace' ? 'ui-monospace, monospace' : undefined,
    fontWeight: style === 'bold' || style === 'bold-italic' ? 700 : undefined,
    fontStyle: style === 'italic' || style === 'bold-italic' ? 'italic' : undefined,
  };
}

export function SiteCopyProvider({ userId, children }: { userId?: string; children: ReactNode }) {
  const locale = useLanguage();
  const t = useT();
  const [editor, setEditor] = useState<string>();
  const [enabled, setEnabled] = useState(false);
  const [selection, setSelection] = useState<Selection>();
  const [rows, setRows] = useState<CopyOverride[]>([]);
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const allowed = !!userId && editor === userId;
  const active = allowed && enabled;

  useEffect(() => {
    setEditor(undefined);
    setEnabled(false);
    setSelection(undefined);
    setNotice('');
    if (!userId) return;
    const controller = new AbortController();
    call<{ allowed: boolean }>('site-copy', { signal: controller.signal }, { access: '1' })
      .then(result => { if (!controller.signal.aborted && result.allowed) setEditor(userId); })
      .catch(() => {});
    return () => controller.abort();
  }, [userId]);

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.hidden || !navigator.onLine) return;
      busy = true;
      const current = generation.current;
      try {
        const updated = await call<CopyOverride[]>('site-copy', { signal: controller.signal, cache: 'no-store' });
        if (!controller.signal.aborted && generation.current === current) setRows(updated);
      } catch { /* Built-in texts remain readable during a connection interruption. */ }
      finally { busy = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    const options = { signal: controller.signal };
    window.addEventListener('focus', refresh, options);
    window.addEventListener('online', refresh, options);
    document.addEventListener('visibilitychange', refresh, options);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  function toggle() {
    if (!allowed) return;
    setNotice('');
    setSelection(undefined);
    setEnabled(value => !value);
  }

  function save(result: CopyOverride | null, field: Selection) {
    generation.current += 1;
    setRows(previous => [
      ...previous.filter(row => row.key !== field.key || row.locale !== field.locale), ...(result ? [result] : []),
    ]);
    setNotice(result ? 'Tekst opgeslagen.' : 'Standaardtekst hersteld.');
  }

  return <context.Provider value={{ active, allowed, rows, toggle, edit: field => { if (active) setSelection(field); } }}>
    {children}
    {active && <aside className="site-copy-tools" aria-label="Teksteditor">
      <span><strong>Bewerkmodus</strong>{notice && <small role="status">{notice}</small>}</span>
      <select aria-label="Kies een vaste tekst" value="" onChange={event => {
        const key = event.target.value;
        if (isCopyKey(key)) setSelection({ key, locale, fallback: t(siteCopy[key].text) });
      }}>
        <option value="">Kies tekst</option>
        {Object.entries(siteCopy).map(([key, entry]) => <option value={key} key={key}>
          {t(entry.text)}{isCopyKey(key) && choiceLocation[key] ? ' · ' + choiceLocation[key] : ''}
        </option>)}
      </select>
      <button type="button" className="secondary" onClick={toggle}>Stoppen</button>
    </aside>}
    {active && selection && <CopyDialog key={selection.key + ':' + selection.locale} field={selection}
      saved={rows.find(row => row.key === selection.key && row.locale === selection.locale)}
      close={() => setSelection(undefined)} onSave={result => save(result, selection)} />}
  </context.Provider>;
}

export function SiteCopyToggle() {
  const editor = useContext(context);
  if (!editor?.allowed) return null;
  return <button type="button" className="owner-menu-row site-copy-toggle" onClick={editor.toggle}>
    <Pencil aria-hidden /><span>{editor.active ? 'Bewerkmodus stoppen' : 'Teksten bewerken'}</span>
  </button>;
}

export function useCopyMode() {
  return !!useContext(context)?.active;
}

function useCopy(id: CopyKey) {
  const editor = useContext(context);
  const locale = useLanguage();
  const translate = useT();
  const fallback = translate(siteCopy[id].text);
  const override = editor?.rows.find(row => row.key === id && row.locale === locale);
  return { editor, locale, fallback, override, text: override?.text ?? fallback };
}

export function useCopyText(id: CopyKey) {
  return useCopy(id).text;
}

export function EditableCopy({ id, insideAction = false }: { id: CopyKey; insideAction?: boolean }) {
  const { editor, locale, fallback, override, text } = useCopy(id);
  const style = override ? textStyle(override.fontSize, override.style) : undefined;
  if (editor?.active && !insideAction) {
    return <button type="button" className="editable-copy" style={style}
      aria-label={'Bewerk tekst: ' + text} onClick={() => editor.edit({ key: id, locale, fallback })}>{text}</button>;
  }
  return <span className={editor?.active ? 'editable-action-text' : override ? 'edited-copy' : undefined}
    data-copy-key={editor?.active && insideAction ? id : undefined} style={style}>{text}</span>;
}

export function CopyAction({ copyId, editWhole = false, labelSuffix, className, onClick, ...props }:
  ComponentPropsWithRef<'button'> & { copyId: CopyKey; editWhole?: boolean; labelSuffix?: string }) {
  const { editor, locale, text } = useCopy(copyId);
  const t = useT();
  return <button {...props}
    className={editor?.active && editWhole ? [className, 'editable-action'].filter(Boolean).join(' ') : className}
    aria-label={editor?.active && editWhole ? 'Bewerk tekst: ' + text
      : labelSuffix !== undefined ? text + labelSuffix : props['aria-label']}
    onClick={event => {
      if (editor?.active) {
        const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-copy-key]') : null;
        const key = target?.dataset.copyKey ?? (editWhole || event.detail === 0 ? copyId : null);
        if (isCopyKey(key)) {
          event.preventDefault();
          editor.edit({ key, locale, fallback: t(siteCopy[key].text) });
          return;
        }
      }
      onClick?.(event);
    }} />;
}

function CopyDialog({ field, saved, close, onSave }: {
  field: Selection; saved?: CopyOverride; close: () => void; onSave: (result: CopyOverride | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const textId = useId();
  // Capture the revision the editor opened, including when another tab publishes while the form is open.
  const [revision] = useState(saved?.revision ?? null);
  const [text, setText] = useState(saved?.text ?? field.fallback);
  const [font, setFont] = useState(saved?.fontSize?.toString() ?? '');
  const [style, setStyle] = useState<CopyStyle>(saved?.style ?? 'default');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fieldCopy = siteCopy[field.key];
  const { limit } = fieldCopy;
  const allowStyle = !('textOnly' in fieldCopy);

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function publish(reset = false) {
    setBusy(true);
    setError('');
    try {
      const updated = await call<CopyOverride | null>('site-copy', post({
        key: field.key, locale: field.locale, revision, reset, text, fontSize: font === '' ? null : Number(font), style,
      }));
      onSave(updated);
      dialog.current?.close();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!busy && text.trim()) void publish();
  }

  return createPortal(<dialog className="storefront-category-sheet site-copy-sheet" data-guide="site-copy" ref={dialog}
    aria-labelledby={heading} onCancel={event => { if (busy) event.preventDefault(); }}
    onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}>Tekst bewerken</h2>
      <Guide screen="site-copy" />
      <button type="button" className="secondary storefront-category-close" aria-label="Sluiten"
        disabled={busy} onClick={() => dialog.current?.close()}><X aria-hidden /></button>
    </div>
    <p className="site-copy-language">{languages[field.locale]}</p>
    <form onSubmit={submit}>
      <div className="site-copy-field">
        <label htmlFor={textId}>Tekst</label>
        <textarea id={textId} autoFocus required rows={limit > 90 ? 3 : 2} maxLength={limit} value={text}
          onChange={event => setText(event.target.value)} disabled={busy} />
      </div>
      {allowStyle && <div className="site-copy-controls">
        <label>Tekstgrootte (px)<input type="number" min={12} max={40} step={1}
          placeholder="Standaard" value={font} onChange={event => setFont(event.target.value)} disabled={busy} /></label>
        <label>Stijl<select value={style} onChange={event => setStyle(event.target.value as CopyStyle)} disabled={busy}>
          {Object.entries(styles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>}
      <div className="site-copy-preview">
        <small>Voorbeeld</small><p style={textStyle(font === '' ? null : Math.min(40, Math.max(12, Number(font))), style)}>{text}</p>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary site-copy-save" disabled={busy || !text.trim()}>{busy ? 'Opslaan…' : 'Opslaan en publiceren'}</button>
      {revision && <button type="button" className="text-button site-copy-reset" disabled={busy}
        onClick={() => void publish(true)}>Standaardtekst herstellen</button>}
    </form>
  </dialog>, document.body);
}
