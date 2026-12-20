import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import './home-explainer.css';

const durationSeconds = 40;
const sessionKey = 'sukufeni:home-explainer';
let sessionFallback = '';

function readSession() {
  try { return sessionStorage.getItem(sessionKey) ?? sessionFallback; } catch { return sessionFallback; }
}

function remember(value: string) {
  sessionFallback = value;
  try { sessionStorage.setItem(sessionKey, value); } catch { /* Storage is optional. */ }
}

export function HomeExplainer() {
  const video = useRef<HTMLVideoElement>(null);
  const replay = useRef<HTMLButtonElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const [collapsed, setCollapsed] = useState(() => readSession() === 'skipped');
  const [remaining, setRemaining] = useState(durationSeconds);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const player = video.current;
    if (!player) return;
    let visible = false;
    let timer = 0;
    function tryAutoplay() {
      if (!player || !visible || readSession() || document.hidden || document.querySelector('dialog[open]') ||
          matchMedia('(prefers-reduced-motion: reduce)').matches ||
          (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
      remember('started');
      player.muted = true;
      void player.play().catch(() => { /* The visitor can use Afspelen. */ });
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.35;
      window.clearTimeout(timer);
      if (visible) timer = window.setTimeout(tryAutoplay, 900);
      else player.pause();
    }, { threshold: 0.35 });
    observer.observe(player);
    function onVisibility() {
      if (document.hidden) player?.pause();
      else tryAutoplay();
    }
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('close', tryAutoplay, true);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('close', tryAutoplay, true);
    };
  }, [collapsed]);

  function updateTime(player: HTMLVideoElement) {
    if (!Number.isFinite(player.duration) || player.duration <= 0) return;
    setProgress(player.currentTime / player.duration);
    setRemaining(Math.max(0, Math.ceil(player.duration - player.currentTime)));
  }

  function toggle() {
    const player = video.current;
    if (!player) return;
    if (!player.paused) return player.pause();
    if (failed) {
      setFailed(false);
      player.load();
    }
    if (player.ended) player.currentTime = 0;
    remember('started');
    void player.play().catch(error => {
      if (error.name !== 'AbortError') setFailed(true);
    });
  }

  function toggleSound() {
    const player = video.current;
    if (!player) return;
    remember('started');
    player.muted = !player.muted;
    setMuted(player.muted);
  }

  function skip() {
    video.current?.pause();
    remember('skipped');
    setCollapsed(true);
    setPlaying(false);
    setMuted(true);
    setEnded(false);
    setFailed(false);
    setRemaining(durationSeconds);
    setProgress(0);
    requestAnimationFrame(() => replay.current?.focus());
  }

  function reopen() {
    remember('started');
    setCollapsed(false);
    requestAnimationFrame(() => {
      playButton.current?.focus();
      void video.current?.play().catch(() => { /* Afspelen remains available. */ });
    });
  }

  return <section className="home-explainer" aria-label="Zo werkt SukuFeni">
    {collapsed ? <button type="button" className="explainer-reopen" ref={replay} onClick={reopen}>
      <Play aria-hidden /> Bekijk de uitleg <span>0:{durationSeconds}</span>
    </button> : <>
      <header className="explainer-header">
        <h2>Zo werkt SukuFeni</h2>
        <button type="button" onClick={skip}>Overslaan</button>
      </header>
      <video ref={video} src="/media/sukufeni-uitleg-met-stem.mp4" poster="/media/sukufeni-uitleg.webp"
        aria-label="Voorbeeld van zoeken, verkopen en bedrijven bekijken op SukuFeni"
        playsInline muted={muted} preload="none"
        onLoadedMetadata={event => updateTime(event.currentTarget)}
        onTimeUpdate={event => updateTime(event.currentTarget)}
        onPlay={() => { setPlaying(true); setEnded(false); }}
        onPause={() => setPlaying(false)}
        onEnded={event => { updateTime(event.currentTarget); setPlaying(false); setEnded(true); }}
        onError={() => { setFailed(true); setPlaying(false); }} />
      <div className="explainer-controls">
        <button type="button" ref={playButton} onClick={toggle}>
          {playing ? <Pause aria-hidden /> : ended ? <RotateCcw aria-hidden /> : <Play aria-hidden />}
          {failed ? 'Opnieuw proberen' : playing ? 'Pauzeren' : ended ? 'Opnieuw afspelen' : 'Afspelen'}
        </button>
        <progress aria-label="Voortgang uitlegvideo" max={1} value={progress} />
        <span>{ended ? 'Afgelopen' : `0:${String(remaining).padStart(2, '0')} resterend`}</span>
        <button type="button" className="explainer-sound" aria-label={muted ? 'Geluid aanzetten' : 'Geluid uitzetten'}
          title={muted ? 'Geluid aanzetten' : 'Geluid uitzetten'} onClick={toggleSound}>
          {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </button>
      </div>
      {failed && <p className="explainer-error" role="status">De uitlegvideo kon niet laden.</p>}
    </>}
  </section>;
}
