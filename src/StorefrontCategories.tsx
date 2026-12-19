import { Pencil, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { call, errorText, post } from './client';
import { Guide } from './Guide';
import type { StorefrontCategory } from './marketplace';

export function StorefrontCategories({ close, onChange }: { close: () => void; onChange: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const heading = useId();
  const [categories, setCategories] = useState<StorefrontCategory[]>();
  const [editing, setEditing] = useState<string>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    call<StorefrontCategory[]>('storefront-categories', { signal: controller.signal })
      .then(items => { if (!controller.signal.aborted) setCategories(items); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); });
    return () => controller.abort();
  }, [attempt]);

  function dismiss() {
    dialog.current?.close();
    close();
  }

  function select(category?: StorefrontCategory) {
    setEditing(category?.id);
    setName(category?.name ?? '');
    setError('');
    setMessage('');
    input.current?.focus();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !categories) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const saved = await call<StorefrontCategory>('storefront-categories', post({ id: editing, name }));
      setCategories([...categories.filter(item => item.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, 'nl')));
      setMessage(editing ? 'Categorie gewijzigd.' : 'Categorie toegevoegd.');
      setEditing(undefined);
      setName('');
      onChange();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="storefront-category-sheet" data-guide="storefront-categories" aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); if (!busy) dismiss(); }}>
    <div className="storefront-category-header">
      <h2 id={heading}>Dienstcategorieën</h2>
      <Guide screen="storefront-categories" />
      <button className="secondary storefront-category-close" type="button" aria-label="Categorieën sluiten" disabled={busy}
        onClick={dismiss}><X aria-hidden /></button>
    </div>
    {categories?.map(item => <div className="storefront-category-row" key={item.id}>
      <strong>{item.name}</strong>
      <button type="button" className="text-button" aria-label={'Wijzig ' + item.name} disabled={busy}
        onClick={() => select(item)}><Pencil aria-hidden /> Wijzigen</button>
    </div>)}
    {!categories && !error && <p role="status">Categorieën laden…</p>}
    {categories && <form onSubmit={save}>
      <label>{editing ? 'Categorienaam wijzigen' : 'Nieuwe categorie'}
        <input ref={input} required minLength={2} maxLength={40} disabled={busy} value={name}
          onChange={event => setName(event.target.value)} />
      </label>
      <button className="primary" disabled={busy}>{busy ? 'Opslaan…' : editing ? 'Categorie opslaan' : 'Categorie toevoegen'}</button>
      {editing && <button type="button" className="text-button" disabled={busy} onClick={() => select()}>Annuleren</button>}
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    {!categories && error && <button className="secondary" onClick={() => setAttempt(value => value + 1)}>Probeer opnieuw</button>}
    {message && <p role="status">{message}</p>}
    <p className="field-hint">Kies de categorie bij het toevoegen of bewerken van een dienst. Kopers zien haar zodra er een actieve dienst in staat.</p>
  </dialog>;
}
