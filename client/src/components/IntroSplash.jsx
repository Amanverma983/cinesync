import { useEffect, useRef, useState } from 'react';
import { BadgeCheck } from 'lucide-react';

const INTRO_SESSION_KEY = 'cinesync_intro_seen_v2';

const WORD_1 = 'Aman';
const WORD_2 = 'Verma';

export default function IntroSplash() {
  const [visible, setVisible] = useState(() => {
    try {
      return !sessionStorage.getItem(INTRO_SESSION_KEY);
    } catch {
      return true;
    }
  });
  const [phase, setPhase] = useState('writing'); // 'writing' | 'entry' | 'exiting'
  const [imgFailed, setImgFailed] = useState(false);

  const canvasRef = useRef(null);
  const dismissedRef = useRef(false);

  const dismiss = () => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    setPhase('exiting');
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setTimeout(() => setVisible(false), 680);
  };

  // Phase timeline (~5.8s total cinematic sequence)
  useEffect(() => {
    if (!visible) return;
    const tEntry = setTimeout(() => {
      if (!dismissedRef.current) setPhase('entry');
    }, 2850);
    const tExit = setTimeout(() => {
      dismiss();
    }, 5650);

    return () => {
      clearTimeout(tEntry);
      clearTimeout(tExit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Real-time Gold Sparks / Chingari Particle Engine on HTML5 Canvas
  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId;
    let width = (canvas.width = window.innerWidth * Math.min(window.devicePixelRatio || 1, 2));
    let height = (canvas.height = window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const handleResize = () => {
      width = canvas.width = window.innerWidth * dpr;
      height = canvas.height = window.innerHeight * dpr;
    };
    window.addEventListener('resize', handleResize);

    const particles = [];
    const goldPalette = ['#FFF7C2', '#FFD95A', '#F5A623', '#FF7B00', '#FFE680', '#FFFFFF'];

    const spawnSparks = (x, y, count = 6, spread = 1, speedScale = 1) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.random() - 0.5) * Math.PI * 2;
        const speed = (1.4 + Math.random() * 5.2) * dpr * speedScale;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed * spread + (Math.random() - 0.5) * 1.6 * dpr,
          vy: Math.sin(angle) * speed - (0.8 + Math.random() * 2.2) * dpr,
          size: (1 + Math.random() * 2.6) * dpr,
          life: 1,
          decay: 0.014 + Math.random() * 0.022,
          color: goldPalette[Math.floor(Math.random() * goldPalette.length)],
          gravity: (0.06 + Math.random() * 0.07) * dpr,
          streak: Math.random() > 0.35,
        });
      }
    };

    const spawnAmbientEmber = () => {
      particles.push({
        x: Math.random() * width,
        y: height + 10 * dpr,
        vx: (Math.random() - 0.5) * 0.9 * dpr,
        vy: -(0.7 + Math.random() * 1.8) * dpr,
        size: (0.8 + Math.random() * 2) * dpr,
        life: 0.9,
        decay: 0.004 + Math.random() * 0.005,
        color: Math.random() > 0.25 ? '#FFD166' : '#FF5A36',
        gravity: -0.005 * dpr,
        streak: false,
      });
    };

    const startTime = performance.now();
    let burstDone = false;

    const render = (now) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, height);

      // Ambient rising golden embers throughout
      if (Math.random() < 0.48) spawnAmbientEmber();

      const cx = width / 2;
      const cy = height / 2;
      const span = Math.min(width * 0.72, 520 * dpr);

      // Word 1 ("Aman") forging spark pen sweep: 350ms -> 1500ms
      if (elapsed >= 350 && elapsed <= 1500) {
        const p = (elapsed - 350) / 1150;
        const sx = cx - span * 0.46 + p * span * 0.44;
        const sy = cy - 18 * dpr + Math.sin(p * Math.PI * 3) * 14 * dpr;
        spawnSparks(sx, sy, 5, 1.15, 0.95);
      }

      // Word 2 ("Verma") forging spark pen sweep: 1350ms -> 2650ms
      if (elapsed >= 1350 && elapsed <= 2650) {
        const p = (elapsed - 1350) / 1300;
        const sx = cx + span * 0.02 + p * span * 0.46;
        const sy = cy + 12 * dpr + Math.cos(p * Math.PI * 3) * 16 * dpr;
        spawnSparks(sx, sy, 6, 1.2, 1.05);
      }

      // Grand Entry Radial Shockwave Burst at 2850ms!
      if (!burstDone && elapsed >= 2850) {
        burstDone = true;
        spawnSparks(cx, cy - 10 * dpr, 95, 1.85, 1.65);
      }

      // Continuous subtle halo sparks during Aman's entry
      if (elapsed >= 2950 && elapsed <= 5100 && Math.random() < 0.65) {
        const ringRadius = (window.innerWidth < 640 ? 78 : 96) * dpr;
        const a = Math.random() * Math.PI * 2;
        spawnSparks(cx + Math.cos(a) * ringRadius, cy - 58 * dpr + Math.sin(a) * ringRadius, 2, 0.9, 0.55);
      }

      // Update & draw sparks with glowing tails
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.life -= p.decay;

        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.shadowBlur = 12 * dpr;
        ctx.shadowColor = '#FFAE00';

        if (p.streak) {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * 0.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 3.1, p.y - p.vy * 3.1);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      onClick={dismiss}
      role="presentation"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#030305] px-4 text-center select-none transition-all duration-700 ease-out ${
        phase === 'exiting' ? 'pointer-events-none scale-110 opacity-0' : 'opacity-100'
      }`}
    >
      {/* Dramatic Doomsday Ambient Cosmic Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_55%_at_50%_48%,rgba(245,166,35,0.16),rgba(178,7,16,0.11)_45%,transparent_75%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[380px] w-[380px] rounded-full bg-amber-500/15 blur-[110px] doomsday-fog sm:h-[580px] sm:w-[580px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[280px] w-[520px] rounded-full bg-cinema-red/18 blur-[120px] doomsday-fog-alt"
      />

      {/* Real-time Gold Sparks Canvas (Chingari) */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 h-full w-full"
      />

      {/* Phase 1: Massive Forged-Gold Cursive Name Word-by-Word Reveal */}
      {phase === 'writing' && (
        <div className="relative z-20 flex flex-col items-center justify-center">
          <p className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-[0.42em] text-amber-300/75 sm:text-xs doomsday-sub-in">
            A Private Cinema Experience
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-0 sm:gap-x-7">
            {/* Word 1: Aman */}
            <h1 className="gold-cursive-text text-[64px] leading-[1.08] sm:text-[108px] md:text-[132px]">
              {WORD_1.split('').map((ch, idx) => (
                <span
                  key={`w1-${idx}`}
                  className="doomsday-letter inline-block"
                  style={{ animationDelay: `${0.32 + idx * 0.22}s` }}
                >
                  {ch}
                </span>
              ))}
            </h1>

            {/* Word 2: Verma */}
            <h1 className="gold-cursive-text text-[64px] leading-[1.08] sm:text-[108px] md:text-[132px]">
              {WORD_2.split('').map((ch, idx) => (
                <span
                  key={`w2-${idx}`}
                  className="doomsday-letter inline-block"
                  style={{ animationDelay: `${1.32 + idx * 0.22}s` }}
                >
                  {ch}
                </span>
              ))}
            </h1>
          </div>

          <div className="doomsday-slash mt-4 h-[2px] w-48 bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_20px_rgba(255,196,0,0.9)] sm:w-80" />
        </div>
      )}

      {/* Phase 2: Shockwave Burst + Grand Creator Entry */}
      {phase !== 'writing' && (
        <div className="relative z-20 flex flex-col items-center justify-center">
          {/* Expanding shockwave ring */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-6 h-44 w-44 rounded-full border-2 border-amber-300/80 shadow-[0_0_45px_rgba(255,196,0,0.8)] doomsday-shockwave sm:h-56 sm:w-56"
          />

          {/* Flash flare */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 h-52 w-52 rounded-full bg-amber-200/70 blur-3xl doomsday-flash"
          />

          {/* Rotating Forged-Gold & Crimson Portal Ring + Large Portrait */}
          <div className="doomsday-portrait-entry relative mb-5 flex items-center justify-center">
            {/* Outer rotating energy ring */}
            <div
              aria-hidden="true"
              className="absolute -inset-3 rounded-full bg-[conic-gradient(from_0deg,#FFD95A,transparent_28%,#E50914_55%,transparent_80%,#FFE680)] opacity-90 blur-[2px] doomsday-ring-spin"
            />
            <div
              aria-hidden="true"
              className="absolute -inset-5 rounded-full bg-amber-400/20 blur-xl"
            />

            {/* Main circular portrait */}
            <div className="relative h-36 w-36 rounded-full bg-gradient-to-tr from-[#B87300] via-[#FFE680] to-[#E50914] p-[3.5px] shadow-[0_0_60px_rgba(255,180,0,0.65)] sm:h-44 sm:w-44">
              <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#09090d]">
                {!imgFailed ? (
                  <img
                    src="/creator-photo.jpg"
                    alt="Aman Verma"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover object-center"
                  />
                ) : (
                  <span className="font-display text-4xl font-extrabold text-amber-200">AV</span>
                )}
              </div>
            </div>
          </div>

          {/* Creator Cursive Gold Title */}
          <div className="doomsday-title-rise flex flex-col items-center">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.42em] text-amber-300/90 sm:text-xs">
              Created By
            </span>
            <div className="mt-0.5 inline-flex items-center gap-2">
              <h2 className="gold-cursive-text text-[54px] leading-[1.1] sm:text-[82px]">
                Aman Verma
              </h2>
              <BadgeCheck className="h-6 w-6 shrink-0 text-amber-400 drop-shadow-[0_0_14px_rgba(255,196,0,0.95)] sm:h-8 sm:w-8" />
            </div>

            <div className="my-3 h-[1.5px] w-40 bg-gradient-to-r from-transparent via-amber-400/80 to-transparent sm:w-64" />

            <div className="flex items-center gap-2.5">
              <span className="font-cinzel text-lg font-extrabold tracking-[0.26em] text-white drop-shadow-[0_0_18px_rgba(229,9,20,0.65)] sm:text-2xl">
                CINE<span className="text-cinema-red">SYNC</span>
              </span>
            </div>
            <span className="mt-1 font-mono text-[9px] uppercase tracking-[0.35em] text-zinc-400 sm:text-[10px]">
              Private Watch Party Platform
            </span>
          </div>
        </div>
      )}

      {/* Subtle Skip Control */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          dismiss();
        }}
        className="absolute bottom-6 right-5 z-30 rounded-full border border-amber-400/25 bg-black/50 px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200/80 backdrop-blur-md transition hover:border-amber-300/60 hover:text-white safe-bottom"
      >
        Skip
      </button>
    </div>
  );
}
