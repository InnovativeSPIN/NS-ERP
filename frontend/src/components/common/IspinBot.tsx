import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/hooks/useLiveData';
import sheet from '@/assets/ispin.webp';

// ispin: the little 3D robot that lives at the bottom of every signed-in page.
// On festival days it dresses up (backend/utils/festivals.js). Its frames are rendered from a 3D model by frontend/tools/render-ispin.mjs.
interface Festival { key: string; outfit: string; greeting: string; fall: string[]; lines: string[] }
const OUTFITS = import.meta.glob<string>('@/assets/ispin_*.webp', { eager: true, query: '?url', import: 'default' });
const outfitOf = (name?: string) => (name ? Object.entries(OUTFITS).find(([file]) => file.endsWith(`/ispin_${name}.webp`))?.[1] : undefined);

const ORANGE = '#ff4a0a';
const DARK = '#333333';
const FACES = ['😡', '🙁', '😐', '🙂', '😍'];
const SIZE = 72;

type Mood = 'happy' | 'wow' | 'sleep' | 'angry' | 'love' | 'sad' | 'cheeky' | 'dizzy' | 'laugh';
type Move = '' | 'walk' | 'hop' | 'dance' | 'spin' | 'flip' | 'shake' | 'snooze';

// [note in Hz, seconds, slide to]
const TUNES: Record<string, [number, number, number?][]> = {
  hi: [[660, 0.08], [880, 0.08], [1320, 0.12]],
  giggle: [[900, 0.06, 1200], [800, 0.06, 1100], [950, 0.06, 1300], [850, 0.09, 1150]],
  wow: [[400, 0.25, 1200]],
  sleep: [[300, 0.35, 180], [260, 0.45, 150]],
  angry: [[220, 0.12, 160], [200, 0.18, 120]],
  love: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.22]],
  sad: [[500, 0.2, 380], [380, 0.35, 250]],
  raspberry: [[140, 0.05], [120, 0.05], [140, 0.05], [110, 0.05], [130, 0.12, 90]],
  dizzy: [[800, 0.12, 400], [400, 0.12, 800], [800, 0.12, 400], [400, 0.18, 200]],
  boing: [[200, 0.18, 700], [700, 0.1, 400]],
  sneeze: [[500, 0.18, 900], [150, 0.15, 80]],
  sing: [[523, 0.16], [587, 0.16], [659, 0.16], [784, 0.16], [659, 0.16], [523, 0.28]],
};

let audio: AudioContext | null = null;
function play(name: string) {
  // browsers allow sound only once the person has clicked or typed somewhere
  if (document.hidden || !(navigator as any).userActivation?.hasBeenActive) return;
  audio ??= new AudioContext();
  let at = audio.currentTime;
  for (const [from, secs, to] of TUNES[name] || []) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = name === 'angry' || name === 'raspberry' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(from, at);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, at + secs);
    gain.gain.setValueAtTime(0.07, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + secs);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + secs);
    at += secs;
  }
}

interface Act { mood: Mood; move: Move; say: string; tune?: string; prop?: string; walk?: boolean; hide?: boolean }
const ACTS: Act[] = [
  { mood: 'happy', move: 'walk', say: 'Just patrolling… very important robot work.', walk: true },
  { mood: 'happy', move: 'walk', say: 'Have you marked attendance? I am watching 👀', walk: true },
  { mood: 'laugh', move: 'dance', say: 'Dance break! 🕺', tune: 'sing', prop: '🎵' },
  { mood: 'wow', move: 'flip', say: 'Did you see that backflip?!', tune: 'boing' },
  { mood: 'cheeky', move: 'shake', say: 'Nyah nyah! Can’t catch me 😜', tune: 'raspberry' },
  { mood: 'sleep', move: 'snooze', say: 'Zzz… five more minutes… zzz', tune: 'sleep', prop: '💤' },
  { mood: 'wow', move: 'hop', say: 'Aa… aaa… ACHOO!', tune: 'sneeze', prop: '💨' },
  { mood: 'love', move: 'hop', say: 'You are doing great today ❤', tune: 'love', prop: '❤️' },
  { mood: 'cheeky', move: '', say: 'Boo! Found you!', tune: 'wow', hide: true },
  { mood: 'cheeky', move: 'walk', say: 'I borrowed your pen. You never had one? Oh.', walk: true, prop: '✏️' },
  { mood: 'happy', move: 'spin', say: 'Wheeeee!', tune: 'giggle' },
  { mood: 'sad', move: '', say: 'Nobody clicked me for ages… 🥺', tune: 'sad', prop: '💧' },
  { mood: 'laugh', move: 'hop', say: 'Knock knock. Who’s there? Assignment. …Run!', tune: 'giggle' },
  { mood: 'happy', move: 'dance', say: 'Lalala… programming for next era ♪', tune: 'sing', prop: '🎶' },
  { mood: 'wow', move: 'hop', say: 'Paper plane away!', tune: 'wow', prop: '✈️' },
  { mood: 'cheeky', move: 'shake', say: 'I did NOT eat your lunch. Burp.', tune: 'raspberry', prop: '🍱' },
];
const POKES: Act[] = [
  { mood: 'happy', move: 'hop', say: 'Hi! I am ispin 👋', tune: 'hi' },
  { mood: 'laugh', move: 'shake', say: 'Hehehe, that tickles!', tune: 'giggle' },
  { mood: 'love', move: 'spin', say: 'Aww, you like me!', tune: 'love', prop: '❤️' },
  { mood: 'cheeky', move: 'flip', say: 'Poke me again, I dare you 😏', tune: 'boing' },
  { mood: 'angry', move: 'shake', say: 'HEY! Stop poking me! 😤', tune: 'angry', prop: '💢' },
];

// The picture is 16 frames wide: a row per mood standing still, then the rows for the moves.
const MOODS: Mood[] = ['happy', 'wow', 'sleep', 'angry', 'love', 'sad', 'cheeky', 'dizzy', 'laugh'];
const HEIGHT = SIZE * 160 / 144;
/** Row, first frame and number of frames for what ispin is doing. */
function frames(mood: Mood, move: Move, right: boolean): [number, number, number] {
  if (move === 'walk') return [mood === 'cheeky' ? 10 : 9, right ? 0 : 8, 8];
  if (move === 'hop' || move === 'dance') return [mood === 'wow' || mood === 'love' ? 12 : 11, mood === 'laugh' || mood === 'love' ? 8 : 0, 8];
  if (move === 'spin') return [mood === 'love' ? 14 : 13, 0, 16];
  return [MOODS.indexOf(mood), 0, 16];
}

function Robot({ mood, move, right, outfit }: { mood: Mood; move: Move; right: boolean; outfit?: string }) {
  const worn = outfitOf(outfit);
  const [row, first, count] = frames(mood, move, right);
  return (
    <span className="relative block" style={{ width: SIZE, height: HEIGHT }} aria-hidden="true">
      <span className="absolute bottom-0 left-1/2 h-2 w-12 -translate-x-1/2 rounded-full bg-black/20 blur-[3px]" />
      <span key={move} className={`ispin-body ispin-${move || 'idle'}`}>
        <span key={`${row}-${first}`} className={`ispin-sheet ispin-f${count}`} style={{
          width: SIZE, height: HEIGHT, backgroundImage: `${worn ? `url(${worn}), ` : ''}url(${sheet})`, backgroundSize: `${SIZE * 16}px ${HEIGHT * 15}px`,
          backgroundPositionX: -first * SIZE, backgroundPositionY: -row * HEIGHT,
          animationDuration: move === 'spin' ? '.9s' : count === 8 ? '.64s' : '2.6s',
          '--from': `${-first * SIZE}px`, '--to': `${-(first + count) * SIZE}px`,
        } as React.CSSProperties} />
      </span>
    </span>
  );
}

/** Snow, petals or confetti falling on ispin alone; clicks go through it. */
const Falling = ({ what }: { what: string[] }) => (
  <span className="pointer-events-none absolute bottom-0 overflow-hidden" style={{ left: -14, width: SIZE + 28, height: HEIGHT + 34, maskImage: 'linear-gradient(transparent, #000 25%, #000 80%, transparent)' }} aria-hidden="true">
    {Array.from({ length: 9 }, (_, i) => (
      <span key={i} className="ispin-fall absolute -top-4" style={{ left: `${(i * 37 + 4) % 90}%`, fontSize: 8 + (i * 5) % 6, animationDuration: `${2.6 + (i * 5) % 4 * 0.5}s`, animationDelay: `${-i * 0.45}s` }}>{what[i % what.length]}</span>
    ))}
  </span>
);

const CSS = `
.ispin-fall{opacity:0;animation:ispin-fall 3s linear infinite}
@keyframes ispin-fall{0%{opacity:0;transform:translate(0,0)}10%{opacity:1}50%{transform:translate(7px,70px) rotate(90deg)}90%{opacity:1}100%{opacity:0;transform:translate(-4px,136px) rotate(190deg)}}
.ispin-body{display:block;position:relative;transform-origin:50% 60%}
.ispin-sheet{display:block;animation-name:ispin-frames;animation-iteration-count:infinite}
.ispin-f8{animation-timing-function:steps(8)}
.ispin-f16{animation-timing-function:steps(16)}
.ispin-walk{animation:ispin-bob .32s ease-in-out infinite}
.ispin-dance{animation:ispin-sway .64s ease-in-out infinite alternate}
.ispin-hop{animation:ispin-jump .64s ease-in-out infinite}
.ispin-flip{animation:ispin-somersault 1.1s ease-in-out 1}
.ispin-shake{animation:ispin-wiggle .18s linear infinite}
.ispin-snooze{animation:ispin-doze 2.6s ease-in-out infinite}
.ispin-prop{animation:ispin-float 1.6s ease-out infinite}
@keyframes ispin-bob{50%{transform:translateY(-4px)}}
@keyframes ispin-frames{from{background-position-x:var(--from)}to{background-position-x:var(--to)}}
@keyframes ispin-sway{from{transform:rotate(-12deg)}to{transform:rotate(12deg) translateY(-6px)}}
@keyframes ispin-jump{40%{transform:translateY(-26px) scale(.95,1.06)}80%{transform:translateY(0) scale(1.08,.92)}}
@keyframes ispin-somersault{30%{transform:translateY(-55px) rotate(-120deg)}70%{transform:translateY(-55px) rotate(-280deg)}100%{transform:rotate(-360deg)}}
@keyframes ispin-wiggle{25%{transform:translateX(-3px) rotate(-6deg)}75%{transform:translateX(3px) rotate(6deg)}}
@keyframes ispin-doze{50%{transform:rotate(9deg) translateY(3px)}}
@keyframes ispin-float{from{opacity:1;transform:translate(0,0)}to{opacity:0;transform:translate(14px,-34px)}}
@media (prefers-reduced-motion:reduce){.ispin-root *{animation:none!important;transition:none!important}}
`;

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// above the bottom navigation bar that small screens have
const floor = () => (window.innerWidth < 1024 ? 76 : 8);
const clampX = (x: number) => Math.max(0, Math.min(window.innerWidth - SIZE, x));
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

export default function IspinBot() {
  const { user } = useAuth();
  const [x, setX] = useState(() => window.innerWidth - SIZE - 16);
  const [right, setRight] = useState(true); // the way it walks
  const xRef = useRef(x);
  xRef.current = x;
  const [lift, setLift] = useState<number | null>(null); // height while being carried
  const [mood, setMood] = useState<Mood>('happy');
  const [move, setMove] = useState<Move>('');
  const [say, setSay] = useState('');
  const [prop, setProp] = useState('');
  const [hidden, setHidden] = useState(false); // ducked under the screen edge
  const [nap, setNap] = useState(() => sessionStorage.getItem('ispinNap') === '1');
  const [quiet, setQuiet] = useState(() => localStorage.getItem('ispinQuiet') === '1');
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [dress, setDress] = useState<Festival | null>(null);
  const dressRef = useRef(dress);
  dressRef.current = dress;
  const timer = useRef<number>();
  const drag = useRef<{ sx: number; sy: number; moved: boolean } | null>(null);
  const pokes = useRef({ n: 0, at: 0 });
  const quietRef = useRef(quiet);
  quietRef.current = quiet;

  const rest = useCallback(() => { setMove(''); setMood('happy'); setSay(''); setProp(''); setHidden(false); }, []);

  const act = useCallback((a: Act, ms = 3800) => {
    window.clearTimeout(timer.current);
    setMood(a.mood);
    setProp(a.prop || '');
    if (a.walk && !calm()) {
      const to = Math.random() * (window.innerWidth - SIZE);
      setRight(to > xRef.current);
      setX(to);
    }
    setMove(a.walk && calm() ? '' : a.move);
    const speak = () => { setHidden(false); setSay(a.say); if (a.tune && !quietRef.current) play(a.tune); };
    if (a.hide && !calm()) { setHidden(true); setSay(''); window.setTimeout(speak, 1500); } else speak();
    timer.current = window.setTimeout(rest, ms);
  }, [rest]);

  const off = !user || ['superadmin', 'super-admin'].includes(String(user.role));

  useEffect(() => {
    if (off) return;
    // the server knows the day; nobody chooses
    api('/ispin/festival').then(({ data }) => {
      setDress(data);
    }).catch(() => undefined); // just its everyday self
  }, [off]);

  // a festival opens with a greeting
  useEffect(() => {
    if (!dress) return;
    const hello = window.setTimeout(() => act({ mood: 'laugh', move: 'hop', say: dress.greeting, tune: 'sing', prop: dress.fall[0] }, 5000), 1600);
    return () => window.clearTimeout(hello);
  }, [dress, act]);

  // does something silly every so often, but leaves people alone while they type
  useEffect(() => {
    if (off || nap || open) return;
    const hello = window.setTimeout(() => { if (!dressRef.current) act(POKES[0]); }, 1500);
    const every = window.setInterval(() => {
      if (document.hidden || typing() || drag.current) return;
      const f = dressRef.current;
      const say = f && Math.random() < 0.4 ? [f.greeting, ...f.lines][Math.floor(Math.random() * (f.lines.length + 1))] : '';
      act(say ? { mood: 'laugh', move: 'dance', say, tune: 'sing', prop: f!.fall[0] } : ACTS[Math.floor(Math.random() * ACTS.length)]);
    }, 14000);
    return () => { window.clearTimeout(hello); window.clearInterval(every); };
  }, [off, nap, open, act]);

  useEffect(() => {
    const onResize = () => setX((v) => clampX(v));
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); window.clearTimeout(timer.current); };
  }, []);

  if (off) return null;

  const setAsleep = (on: boolean) => {
    sessionStorage.setItem('ispinNap', on ? '1' : '0');
    setNap(on);
    setOpen(false);
    rest();
  };
  if (nap) {
    return (
      <button type="button" onClick={() => setAsleep(false)} aria-label="Wake ispin" title="Wake ispin"
        className="fixed right-0 z-[45] rounded-l-full border bg-white px-2 py-1 text-lg shadow" style={{ bottom: floor() + 8 }}>🤖💤</button>
    );
  }

  const poke = () => {
    const now = Date.now();
    pokes.current = { n: now - pokes.current.at < 2500 ? pokes.current.n + 1 : 0, at: now };
    act(POKES[Math.min(pokes.current.n, POKES.length - 1)], 2800);
    setOpen(true);
    setError('');
  };

  const down = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, moved: false };
  };
  const moving = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8)) return;
    if (!d.moved) { d.moved = true; setOpen(false); act({ mood: 'wow', move: 'shake', say: 'Put me down! Put me down!', tune: 'wow' }, 60000); }
    setX(clampX(e.clientX - SIZE / 2));
    setLift(Math.max(0, window.innerHeight - e.clientY - SIZE / 2));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) return poke();
    setLift(null);
    act({ mood: 'dizzy', move: 'snooze', say: 'Ouch… the room is spinning 💫', tune: 'dizzy', prop: '💫' }, 3500);
  };

  const pick = (n: number) => {
    setRating(n);
    const moods: Mood[] = ['sad', 'sad', 'happy', 'laugh', 'love'];
    act({ mood: moods[n - 1], move: n > 3 ? 'hop' : '', say: ['Oh no…', 'Hmm, sorry.', 'Okay-ish?', 'Yay!', 'I love you too!'][n - 1], tune: n > 3 ? 'love' : n < 3 ? 'sad' : 'hi' }, 3000);
  };

  const send = async () => {
    setSending(true);
    setError('');
    try {
      await api('/ispin/feedback', { method: 'POST', body: JSON.stringify({ rating, message: text, platform: 'web' }) });
      setOpen(false);
      setRating(0);
      setText('');
      act({ mood: 'love', move: 'dance', say: 'Sent! I ran all the way to the Super Admin 🏃', tune: 'sing', prop: '💌' }, 4500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send');
    } finally {
      setSending(false);
    }
  };

  const left = x > window.innerWidth / 2;

  return (
    <div className="ispin-root print:hidden">
      <style>{CSS}</style>
      <div className="fixed z-[45]" style={{
        left: x,
        bottom: hidden ? -SIZE * 1.3 : lift ?? floor(),
        transition: drag.current?.moved ? 'none' : 'left 3s linear, bottom .45s cubic-bezier(.4,1.6,.6,1)',
      }}>
        {say && !open && (
          <p role="status" className={`pointer-events-none absolute bottom-full mb-1 w-44 rounded-2xl border-2 bg-white px-3 py-1.5 text-xs font-semibold shadow-lg ${left ? 'right-2' : 'left-2'}`} style={{ borderColor: ORANGE, color: DARK }}>{say}</p>
        )}
        {dress && !hidden && <Falling what={dress.fall} />}
        {prop && <span className="ispin-prop pointer-events-none absolute -top-1 right-0 text-xl" aria-hidden="true">{prop}</span>}
        <button type="button" aria-label="ispin the robot. Click to play or give feedback" className="block cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={down} onPointerMove={moving} onPointerUp={up} onPointerCancel={up} onClick={(e) => { if (e.detail === 0) poke(); }}>
          <Robot mood={mood} move={move} right={right} outfit={dress?.outfit} />
        </button>
      </div>

      {open && (
        <div role="dialog" aria-label="Tell ispin" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          className="fixed z-[46] w-[min(20rem,calc(100vw-1rem))] rounded-2xl border-2 bg-white p-3 shadow-2xl"
          style={{ borderColor: ORANGE, color: DARK, bottom: floor() + SIZE * 1.15, left: Math.max(8, Math.min(window.innerWidth - Math.min(320, window.innerWidth - 16) - 8, x - 124)) }}>
          <div className="flex items-center justify-between">
            <p className="font-mono text-sm font-bold">{'{'}<span style={{ color: ORANGE }}>i</span>{'}'}<span style={{ color: ORANGE }}>spin</span> wants to know</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="px-2 text-lg leading-none">×</button>
          </div>
          <p className="mt-1 text-xs">How is the ERP treating you? This goes to the Super Admin with your name.</p>
          <div className="mt-2 flex justify-between">
            {FACES.map((face, i) => (
              <button key={face} type="button" onClick={() => pick(i + 1)} aria-label={`${i + 1} out of 5`} aria-pressed={rating === i + 1}
                className={`rounded-full p-1 text-2xl transition-transform hover:scale-125 ${rating === i + 1 ? 'scale-125 bg-orange-100' : ''}`}>{face}</button>
            ))}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} aria-label="Your feedback" placeholder="Tell me anything…"
            className="mt-2 w-full resize-none rounded-lg border border-gray-300 bg-white p-2 text-sm" />
          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
          <button type="button" disabled={!rating || sending} onClick={send} className="mt-1 w-full rounded-lg py-2 text-sm font-bold text-white disabled:opacity-40" style={{ background: DARK }}>
            {sending ? 'Sending…' : rating ? 'Send' : 'Pick a face to send'}
          </button>
          <div className="mt-2 flex justify-between text-xs font-semibold">
            <button type="button" onClick={() => act(ACTS[Math.floor(Math.random() * ACTS.length)], 3000)}>🎪 Do a trick</button>
            <button type="button" aria-pressed={!quiet} onClick={() => { localStorage.setItem('ispinQuiet', quiet ? '0' : '1'); setQuiet(!quiet); }}>{quiet ? '🔇 Sound off' : '🔊 Sound on'}</button>
            <button type="button" onClick={() => setAsleep(true)}>😴 Nap</button>
          </div>
        </div>
      )}
    </div>
  );
}
