import { useEffect, useState, type FormEvent } from 'react';
import { districts } from './catalog';
import { call, errorText, post } from './client';
import { Options } from './Seller';

export type ProfileDetails = { name: string; district: string };

export function ProfileSettings({ profile, email, onSave }: {
  profile: ProfileDetails; email: string; onSave: (profile: ProfileDetails) => void;
}) {
  const [name, setName] = useState(profile.name);
  const [district, setDistrict] = useState(profile.district);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { setName(profile.name); setDistrict(profile.district); }, [profile.name, profile.district]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await call<ProfileDetails>('profile', post({ name, district }));
      setName(saved.name);
      setDistrict(saved.district);
      onSave(saved);
      setNotice('Profiel opgeslagen.');
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h1>Profiel bewerken</h1>
    <form onSubmit={save}>
      <label>Openbare weergavenaam<input autoComplete="name" required minLength={2} maxLength={60} value={name}
        onChange={event => { setName(event.target.value); setNotice(''); }} /></label>
      <label>District (optioneel)<select value={district} onChange={event => { setDistrict(event.target.value); setNotice(''); }}>
        <Options choices={districts} empty="Selecteer een district" />
      </select></label>
      <p>E-mailadres voor inloggen<br /><strong>{email}</strong></p>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Opslaan…' : 'Profiel opslaan'}</button>
    </form>
  </section>;
}
