// A format check only. Preserve accents, single names and regional punctuation.
export function personName(input: unknown) {
  if (typeof input !== 'string') return '';
  const name = input.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const key = name.toLowerCase().replace(/[^\p{L}]/gu, '');
  if (name.length > 60 || key.length < 2 || !/^[\p{L}][\p{L}\p{M} .’'‐‑-]*$/u.test(name) ||
    /^(admin(istrator)?|support|moderator|(?:sukufeni|baiseri).*|test(user)?|unknown|null|undefined|asdf|qwerty|fake|nobody)$/u.test(key) ||
    /(.)\1{3}/u.test(key) || /\.(com|net|org|sr|nl|io|app)\b/i.test(name)) return '';
  return name;
}
export const nameError = 'Gebruik je eigen naam met letters, zonder gebruikersnaam, link of telefoonnummer.';
