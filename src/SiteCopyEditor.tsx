import { Move, Pencil, X } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Guide } from './Guide';
import { useLanguage, useT } from './Locale';
import { call, errorText, post } from './client';
import { isCopyKey, siteCopy, type CopyKey, type CopyLocale, type CopyOverride, type CopyStyle } from './siteCopy';
import { isLayoutKey, isSpacing, maxSpacing, siteLayout, wideLayoutQuery, type LayoutKey, type LayoutOverride, type Spacing } from './siteLayout';

type Selection = { key: CopyKey; locale: CopyLocale; fallback: string };
const languages: Record<CopyLocale, string> = { nl: 'Nederlands', en: 'English', srn: 'Sranantongo' };
const styles: Record<CopyStyle, string> = { default: 'Standaard', bold: 'Vet', italic: 'Cursief', 'bold-italic': 'Vet cursief', serif: 'Met schreef', monospace: 'Monospace' };
const choiceLocation: Partial<Record<CopyKey, string>> = {
  'nav-search': 'navigatie', 'search-title': 'kop', 'nav-messages': 'navigatie', 'messages-title': 'kop',
  'catalog-businesses': 'tabblad', 'business-directory-title': 'kop', 'store-message': 'winkel', 'listing-contact': 'advertentie',
};

const copyGroups: Record<string, CopyKey[]> = {};
for (const key of Object.keys(siteCopy) as CopyKey[]) {
  const group = key.split('-')[0];
  const label = ({
    header: 'Navigatie', nav: 'Navigatie', home: 'Startpagina', intro: 'Startpagina',
    profile: 'Profiel', store: 'Winkel', catalog: 'Zoeken en winkel', search: 'Zoeken en winkel',
    business: 'Zoeken en winkel', listing: 'Advertentie', sell: 'Advertentie plaatsen', field: 'Formuliervelden',
    account: 'Account', traffic: 'Statistieken', stats: 'Statistieken', messages: 'Berichten',
  } as Record<string, string>)[group] ?? 'Overig';
  (copyGroups[label] ??= []).push(key);
}

const context = createContext<{
  active: boolean; allowed: boolean; rows: CopyOverride[]; layoutMode: boolean; editLayout: (key: LayoutKey) => void;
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
  const [mode, setMode] = useState<'text' | 'layout'>('text');
  const [layoutKey, setLayoutKey] = useState<LayoutKey>();
  const [layout, setLayout] = useState<LayoutOverride[]>([]);
  const [draft, setDraft] = useState<Spacing>();
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const allowed = !!userId && editor === userId;
  const active = allowed && enabled;
  const layoutMode = active && mode === 'layout';

  useEffect(() => {
    setEditor(undefined);
    setEnabled(false);
    setMode('text');
    setLayoutKey(undefined);
    setDraft(undefined);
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
        const updated = await call<{ copy: CopyOverride[]; layout: LayoutOverride[] } | CopyOverride[]>('site-copy', {
          signal: controller.signal, cache: 'no-store',
        }, { bundle: '1' });
        if (controller.signal.aborted || generation.current !== current) return;
        // A tab may briefly reach an older deployment during a release.
        if (Array.isArray(updated)) setRows(updated);
        else {
          setRows(updated.copy);
          setLayout(updated.layout);
        }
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
    closeLayout();
    setMode('text');
    setEnabled(value => !value);
  }

  function save(result: CopyOverride | null, field: Selection) {
    generation.current += 1;
    setRows(previous => [
      ...previous.filter(row => row.key !== field.key || row.locale !== field.locale), ...(result ? [result] : []),
    ]);
    setNotice(result ? 'Tekst opgeslagen.' : 'Standaardtekst hersteld.');
  }

  function closeLayout() {
    setLayoutKey(undefined);
    setDraft(undefined);
  }

  function saveLayout(result: LayoutOverride | null, key: LayoutKey) {
    generation.current += 1;
    setLayout(previous => [...previous.filter(row => row.key !== key), ...(result ? [result] : [])]);
    setDraft(undefined);
    setNotice(result ? 'Afstand opgeslagen.' : 'Standaardafstand hersteld.');
  }

  const visibleLayout = layoutMode && layoutKey && draft
    ? [...layout.filter(row => row.key !== layoutKey), { key: layoutKey, spacing: draft }]
    : layout;

  return <context.Provider value={{ active: active && !layoutMode, allowed, layoutMode, rows, toggle,
    edit: field => { if (active && !layoutMode) setSelection(field); },
    editLayout: key => { if (layoutMode) setLayoutKey(key); },
  }}>
    {visibleLayout.length > 0 && <style>{spacingRules(visibleLayout)}</style>}
    {children}
    {active && <aside className="site-copy-tools" aria-label="Teksteditor">
      {notice && <small role="status">{notice}</small>}
      <div className="site-copy-toolbar">
        <button type="button" className="secondary" aria-pressed={!layoutMode}
          onClick={() => { setMode('text'); setNotice(''); }}>Tekst</button>
        <button type="button" className="secondary" aria-pressed={layoutMode}
          onClick={() => { setMode('layout'); setNotice(''); }}>Afstand</button>
        {layoutMode ? <select aria-label="Kies een onderdeel" value="" onChange={event => {
          const key = event.target.value;
          if (isLayoutKey(key)) setLayoutKey(key);
        }}>
          <option value="">Kies onderdeel</option>
          {Object.entries(siteLayout).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select> : <select aria-label="Kies een vaste tekst" value="" onChange={event => {
          const key = event.target.value;
          if (isCopyKey(key)) setSelection({ key, locale, fallback: t(siteCopy[key].text) });
        }}>
          <option value="">Kies tekst</option>
          {Object.entries(copyGroups).map(([label, keys]) => <optgroup key={label} label={label}>
            {keys.map(key => <option value={key} key={key}>
              {t(siteCopy[key].text)}{choiceLocation[key] ? ' · ' + choiceLocation[key] : ''}
            </option>)}
          </optgroup>)}
        </select>}
        <button type="button" className="secondary" onClick={toggle}>Stoppen</button>
      </div>
    </aside>}
    {active && !layoutMode && selection && <CopyDialog key={selection.key + ':' + selection.locale} field={selection}
      saved={rows.find(row => row.key === selection.key && row.locale === selection.locale)}
      close={() => setSelection(undefined)} onSave={result => save(result, selection)} />}
    {layoutMode && layoutKey && <LayoutDialog key={layoutKey} region={layoutKey}
      saved={layout.find(row => row.key === layoutKey)} preview={setDraft}
      close={closeLayout} onSave={result => saveLayout(result, layoutKey)} />}
  </context.Provider>;
}

export function SiteCopyToggle() {
  const editor = useContext(context);
  if (!editor?.allowed) return null;
  return <button type="button" className="owner-menu-row site-copy-toggle" onClick={editor.toggle}>
    <Pencil aria-hidden /><span>{(editor.active || editor.layoutMode) ? 'Bewerkmodus stoppen' : 'Teksten bewerken'}</span>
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

export function EditableCopy({ id, insideAction = false, inLabel = false }: {
  id: CopyKey; insideAction?: boolean; inLabel?: boolean;
}) {
  const { editor, locale, fallback, override, text } = useCopy(id);
  const style = override ? textStyle(override.fontSize, override.style) : undefined;
  if (editor?.active && !insideAction) {
    const edit = () => editor.edit({ key: id, locale, fallback });
    const label = 'Bewerk tekst: ' + text;
    if (inLabel) return <span role="button" tabIndex={0} className="editable-action-text" style={style} aria-label={label}
      onClick={event => { event.preventDefault(); edit(); }}
      onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); edit(); } }}>{text}</span>;
    return <button type="button" className="editable-copy" style={style} aria-label={label} onClick={edit}>{text}</button>;
  }
  return <span className={editor?.active ? 'editable-action-text' : override ? 'edited-copy' : undefined}
    data-copy-key={editor?.active && insideAction ? id : undefined} style={style}>{text}</span>;
}

type EditableAction = { copyId: CopyKey; editWhole?: boolean };

function useCopyAction({ copyId, editWhole }: EditableAction) {
  const { editor, locale, text } = useCopy(copyId);
  const t = useT();
  return {
    highlighted: editor?.active && editWhole,
    text,
    edit(event: MouseEvent<HTMLElement>) {
      if (!editor?.active) return false;
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-copy-key]') : null;
      const key = target?.dataset.copyKey ?? (editWhole || event.detail === 0 ? copyId : null);
      if (!isCopyKey(key)) return false;
      event.preventDefault();
      editor.edit({ key, locale, fallback: t(siteCopy[key].text) });
      return true;
    },
  };
}

export function CopyAction({ copyId, editWhole = false, labelSuffix, className, onClick, ...props }:
  ComponentPropsWithRef<'button'> & EditableAction & { labelSuffix?: string }) {
  const { highlighted, text, edit } = useCopyAction({ copyId, editWhole });
  return <button {...props}
    className={highlighted ? [className, 'editable-action'].filter(Boolean).join(' ') : className}
    aria-label={highlighted ? 'Bewerk tekst: ' + text : labelSuffix !== undefined ? text + labelSuffix : props['aria-label']}
    onClick={event => { if (!edit(event)) onClick?.(event); }} />;
}

export function CopyLink({ copyId, onClick, ...props }: ComponentPropsWithRef<'a'> & { copyId: CopyKey }) {
  const { edit } = useCopyAction({ copyId });
  return <a {...props} onClick={event => { if (!edit(event)) onClick?.(event); }} />;
}

export function CopySummary({ copyId, ...props }: ComponentPropsWithRef<'summary'> & { copyId: CopyKey }) {
  const { edit } = useCopyAction({ copyId });
  return <summary {...props} onClick={event => { if (!edit(event)) props.onClick?.(event); }} />;
}

export function LayoutHandle({ region }: { region: LayoutKey }) {
  const editor = useContext(context);
  if (!editor?.layoutMode) return null;
  return <button className="site-layout-handle" type="button" aria-label={'Afstand aanpassen: ' + siteLayout[region]}
    title={siteLayout[region]} onClick={() => editor.editLayout(region)}><Move aria-hidden /></button>;
}

function spacingRules(rows: { key: LayoutKey; spacing: Spacing }[]) {
  const rules = (screen: keyof Spacing) => rows.flatMap(({ key, spacing }) => {
    const value = spacing[screen];
    return isLayoutKey(key) && typeof value === 'number' && isSpacing(spacing)
      ? [`.site-layout-${key}{--site-spacing-${key}:${value}px}`] : [];
  }).join('');
  return `@media not all and ${wideLayoutQuery}{${rules('narrow')}}@media ${wideLayoutQuery}{${rules('wide')}}`;
}

function LayoutDialog({ region, saved, close, onSave, preview }: {
  region: LayoutKey; saved?: LayoutOverride; close: () => void;
  onSave: (result: LayoutOverride | null) => void; preview: (spacing: Spacing) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [revision] = useState(saved?.revision ?? null);
  const [narrow, setNarrow] = useState(saved?.spacing.narrow?.toString() ?? '');
  const [wide, setWide] = useState(saved?.spacing.wide?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const spacing = (small: string, large: string): Spacing => ({
    narrow: small === '' ? null : Number(small), wide: large === '' ? null : Number(large),
  });

  useEffect(() => { dialog.current?.showModal(); }, []);

  function change(small: string, large: string) {
    setNarrow(small);
    setWide(large);
    const next = spacing(small, large);
    if ((next.narrow === null && next.wide === null) || isSpacing(next)) preview(next);
  }

  async function publish(reset: boolean) {
    const next = spacing(narrow, wide);
    if (busy || (!reset && !isSpacing(next))) return;
    setBusy(true);
    setError('');
    try {
      const result = await call<LayoutOverride | null>('site-copy', post({ key: region, revision, reset, spacing: next }), { layout: '1' });
      onSave(result);
      dialog.current?.close();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return createPortal(<dialog className="storefront-category-sheet site-copy-sheet site-layout-sheet" data-guide="site-layout"
    ref={dialog} aria-labelledby={heading} onCancel={event => { if (busy) event.preventDefault(); }}
    onClose={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}>Afstand aanpassen</h2>
      <Guide screen="site-layout" />
      <button type="button" className="secondary storefront-category-close" aria-label="Sluiten"
        disabled={busy} onClick={() => dialog.current?.close()}><X aria-hidden /></button>
    </div>
    <p className="site-copy-language">{siteLayout[region]}</p>
    <form onSubmit={event => { event.preventDefault(); void publish(false); }}>
      <div className="site-copy-controls">
        <label>Telefoon (px)<input type="number" min={0} max={maxSpacing} step={1} placeholder="Standaard"
          value={narrow} disabled={busy} onChange={event => change(event.target.value, wide)} /></label>
        <label>Breed scherm (px)<input type="number" min={0} max={maxSpacing} step={1} placeholder="Standaard"
          value={wide} disabled={busy} onChange={event => change(narrow, event.target.value)} /></label>
      </div>
      <p className="field-hint">De pagina achter dit venster toont een voorbeeld. Leeg gebruikt de standaardafstand.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary site-copy-save" disabled={busy || !isSpacing(spacing(narrow, wide))}>
        {busy ? 'Opslaan…' : 'Opslaan en publiceren'}
      </button>
      {revision && <button type="button" className="text-button site-copy-reset" disabled={busy}
        onClick={() => void publish(true)}>Standaardafstand herstellen</button>}
    </form>
  </dialog>, document.body);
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
