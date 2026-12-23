export type Ticket = { user_id: string; ticket: string; serial: number };
export type SelectionStep = {
  kind: 'prize' | 'reserve';
  order: number;
  remaining: number;
  index: number;
  ticket: string;
  user: string;
};
export function drawRaffle(tickets: Ticket[], prizeCount: number, reserveCount: number, selectIndex: (size: number) => number) {
  let available = tickets.slice();
  const seen = new Set(available.map(ticket => ticket.user_id));
  const count = Math.min(prizeCount + reserveCount, seen.size);
  const steps: SelectionStep[] = [];
  for (let i = 0; i < count; i += 1) {
    const index = selectIndex(available.length);
    const winner = available[index];
    if (!winner) throw new RangeError('Ongeldige trekkingspositie.');
    steps.push({ kind: i < prizeCount ? 'prize' : 'reserve', order: i < prizeCount ? i + 1 : i - prizeCount + 1,
      remaining: available.length, index, ticket: winner.ticket, user: winner.user_id });
    available = available.filter(item => item.user_id !== winner.user_id);
  }
  return steps;
}
