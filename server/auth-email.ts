const messages = {
  'email-verification': {
    title: 'Bevestig je e-mailadres',
    instruction: 'Vul deze code in op SukuFeni om je e-mailadres te bevestigen. Daarna kun je advertenties plaatsen en je eigen winkel delen.',
  },
  'forget-password': {
    title: 'Stel een nieuw wachtwoord in',
    instruction: 'Vul deze code in op SukuFeni om een nieuw wachtwoord te kiezen.',
  },
  'sign-in': {
    title: 'Je inlogcode',
    instruction: 'Vul deze code in op SukuFeni om in te loggen.',
  },
};

export function authEmail(type: string, code: string) {
  if (!Object.hasOwn(messages,type) || !/^\d{6}$/.test(code)) return;
  const { title, instruction } = messages[type as keyof typeof messages];
  const notice='Deel deze code met niemand. Heb je deze code niet aangevraagd? Dan kun je deze e-mail negeren.';
  return {
    subject: title+' | SukuFeni',
    text: `${title}\n\n${instruction}\n\n${code}\n\n${notice}\n\nSukuFeni · https://www.sukufeni.com/`,
    html: `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background:#eef4ee;color:#16392b;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#fff;border:1px solid #dce6db;border-radius:16px">
<tr><td style="padding:22px;background:#19563e;color:#fff;border-radius:15px 15px 0 0;font-size:24px;font-weight:bold">
<img src="https://www.sukufeni.com/icons/baiseri-180.png" alt="" width="36" height="36" style="vertical-align:middle;margin-right:8px;border-radius:8px"> SukuFeni</td></tr>
<tr><td style="padding:26px 22px"><h1 style="margin:0 0 14px;font-size:24px;line-height:1.25">${title}</h1>
<p style="margin:0 0 20px;line-height:1.55">${instruction}</p>
<p style="text-align:center;margin:0 0 20px;background:#f9e8aa;border-radius:10px;padding:14px 8px;font-size:30px;font-weight:bold;letter-spacing:7px">${code}</p>
<p style="margin:0;line-height:1.5;color:#4a5f54;font-size:14px">${notice}</p></td></tr>
<tr><td style="padding:0 22px 22px"><a href="https://www.sukufeni.com/" style="color:#19563e">SukuFeni.com</a></td></tr>
</table></td></tr></table></body></html>`,
  };
}
