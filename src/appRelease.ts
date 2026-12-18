import packageInfo from '../package.json' with { type: 'json' };

export type AppRelease = { version: string; changes: string[] };

const version = packageInfo.version.split('-')[0];

export const appRelease: AppRelease = {
  version,
  changes: [
    'In Profiel zie je meteen je advertenties en hoeveel keer ze zijn bekeken.',
    'Het cijfer bij Profiel wijst je op nieuwe gesprekken, passende advertenties en verkoopkansen.',
    'Seri legt op Verkoopkansen uit hoe je op een zoekvraag kunt inspelen.',
    'Beheerders kunnen gebruikers, advertentieplaatsen en marktplaatscijfers beheren.',
  ],
};

const versionPattern = /^\d+\.\d+\.\d+$/;

export function isAppRelease(value: unknown): value is AppRelease {
  if (!value || typeof value !== 'object') return false;
  const release = value as Partial<AppRelease>;
  return typeof release.version === 'string' && versionPattern.test(release.version)
    && Array.isArray(release.changes) && release.changes.every(change => typeof change === 'string' && change.trim());
}

export function isNewerVersion(candidate: string, current: string) {
  if (!versionPattern.test(candidate)) return false;
  if (!versionPattern.test(current)) return true;
  const before = current.split('.').map(Number);
  const after = candidate.split('.').map(Number);
  const difference = after.findIndex((part, index) => part !== before[index]);
  return difference >= 0 && after[difference] > before[difference];
}
