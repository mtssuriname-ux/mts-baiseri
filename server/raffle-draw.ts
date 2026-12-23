import { randomInt } from 'node:crypto';
import { drawRaffle as draw, type Ticket } from '../src/raffle-selection.js';

export type { Ticket } from '../src/raffle-selection.js';

export function drawRaffle(tickets: Ticket[], prizeCount: number, reserveCount: number) {
  return draw(tickets,prizeCount,reserveCount,randomInt);
}
