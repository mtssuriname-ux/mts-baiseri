import saveSound from './success-save.mp3';
import saleSound from './success-sale.mp3';

const preference = 'sukufeni-success-sound';
const sources = { save: saveSound, sale: saleSound };
export type SuccessCue = keyof typeof sources;
let enabled: boolean | undefined;
let player: HTMLAudioElement | undefined;
let currentCue: SuccessCue | undefined;

export function successSoundEnabled() {
  if (enabled === undefined) {
    try { enabled = localStorage.getItem(preference) === 'on'; }
    catch { enabled = false; }
  }
  return enabled;
}

export function setSuccessSound(next: boolean) {
  enabled = next;
  try { localStorage.setItem(preference, next ? 'on' : 'off'); }
  catch { /* Keep the setting for this session. */ }
  if (next) playSuccessSound();
  else player?.pause();
}

export function playSuccessSound(cue: SuccessCue = 'save') {
  if (!successSoundEnabled() || document.hidden) return;
  player ??= new Audio();
  player.volume = 0.35;
  if (currentCue !== cue) {
    player.src = sources[cue];
    currentCue = cue;
  }
  player.currentTime = 0;
  void player.play().catch(() => { /* Visual feedback also works when playback is blocked. */ });
}
