export type FeniMood = 'win' | 'happy' | 'oops' | 'news' | 'tip';

export function Mascot({ mood, speaking = false }: { mood: FeniMood; speaking?: boolean }) {
  const smile = mood === 'win' || mood === 'happy';
  return <svg className="seri-face" data-speaking={speaking || undefined} viewBox="0 0 80 84" aria-hidden="true">
    <path d="M39 22C15 3 56 -7 51 12Q49 19 40 23" stroke="#dea333" strokeWidth="5" fill="none"/>
    <path d="M8 42Q8 36 14 32L34 17Q40 13 46 17L66 32Q72 36 72 42V65Q72 78 59 78H21Q8 78 8 65Z" fill="#12523d" stroke="#fffdf7" strokeWidth="3"/>
    <circle cx="40" cy="26" r="4" fill="#ffd369"/>
    <rect x="15" y="36" width="50" height="34" rx="16" fill="#e3fff1"/>
    <g fill="#104832" stroke="#104832" strokeLinecap="round" strokeWidth="3.5">
      {smile ? <path fill="none" d="M25 51q4-8 8 0m14 0q4-8 8 0"/> :
        <path d="M29 47v5m22-5v5" />}
      {mood === 'oops' && <path fill="none" strokeWidth="2" d="M25 44l7-3m16 0l7 3" />}
      {speaking && <ellipse className="seri-mouth-speaking" cx="40" cy="60" rx="5" ry="4" strokeWidth="1" />}
      <path className="seri-mouth-rest" fill="none" d={mood === 'oops' ? 'M35 62q5-6 10 0' : 'M34 58q6 7 12 0'}/>
    </g>
    <path d="M21 57h5m28 0h5" stroke="#f4bd43" strokeWidth="4" strokeLinecap="round"/>
  </svg>;
}
