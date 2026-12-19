import type { NeonQueryFunction } from '@neondatabase/serverless';

export function username(input: unknown) {
  if (typeof input !== 'string') return '';
  const value = input.trim().toLowerCase();
  return /^[a-z][a-z0-9_-]{1,22}[a-z0-9]$/.test(value) &&
    !/^(lid-|(?:sukufeni|baiseri|admin|administrator|support|moderator)(?:$|[-_]))/.test(value) ? value : '';
}

export const usernameError = 'Kies 3 tot 24 tekens. Begin met een letter en gebruik letters, cijfers, een koppelteken of een liggend streepje.';
export const usernameTaken = 'Deze gebruikersnaam is al in gebruik. Kies een andere.';

type Sql = NeonQueryFunction<false, false>;

export function claimUsername(sql: Sql, name: string, token: string) {
  return sql`
    INSERT INTO public.market_usernames(username,claim_token,reserved_until)
    VALUES (${name},${token}::uuid,now()+interval '15 minutes')
    ON CONFLICT(username) DO UPDATE SET claim_token=EXCLUDED.claim_token,reserved_until=EXCLUDED.reserved_until
    WHERE market_usernames.user_id IS NULL AND market_usernames.reserved_until<=now()
    RETURNING username
  `;
}

export function releaseUsername(sql: Sql, name: string, token: string) {
  return sql`DELETE FROM public.market_usernames WHERE username=${name} AND claim_token=${token}::uuid`;
}
