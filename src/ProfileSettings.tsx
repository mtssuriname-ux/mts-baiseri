import { say } from './Seri';
import { useEffect, useState, type FormEvent } from 'react';
import { districts } from './catalog';
import { call, errorText, post } from './client';
import { Options } from './Seller';

export type ProfileDetails = { name: string; username: string; district: string };

export function ProfileSettings({ profile, email, onSave }: {
  profile: ProfileDetails; email: string; onSave: (profile: ProfileDetails) => void;
}) {
  const [username, setUsername] = useState(profile.username);
  const [district, setDistrict] = useState(profile.district);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setUsername(profile.username); setDistrict(profile.district); }, [profile.username, profile.district]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const saved = await call<ProfileDetails>('profile', post({ username: username.trim(), district }));
      setUsername(saved.username);
      setDistrict(saved.district);
      onSave(saved);
      say('Profiel opgeslagen.');
    } catch (error) {
      say("Dat is niet gelukt. Bekijk de melding op deze pagina.", "oops");
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <h1>Profiel bewerken</h1>
    <form onSubmit={save}>
      <label>Openbare gebruikersnaam<input autoComplete="username" autoCapitalize="none" spellCheck={false}
        required minLength={3} maxLength={24} pattern={'[A-Za-z][A-Za-z0-9_\\-]{1,22}[A-Za-z0-9]'} value={username}
        onChange={event => { setUsername(event.target.value); }} />
        <small className="field-hint">Dit zien anderen bij je advertenties en gesprekken.</small>
      </label>
      <p>Officiële naam · privé<br /><strong>{profile.name}</strong></p>
      <label>District (optioneel)<select value={district} onChange={event => { setDistrict(event.target.value); }}>
        <Options choices={districts} empty="Selecteer een district" />
      </select></label>
      <p>E-mailadres voor inloggen<br /><strong>{email}</strong></p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Opslaan…' : 'Profiel opslaan'}</button>
    </form>
  </section>;
}
