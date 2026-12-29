import { useEffect, useState } from 'react';
import { BadgeCheck } from 'lucide-react';

const INTRO_SESSION_KEY = 'cinesync_intro_seen';

export default function IntroSplash() {
  const [visible, setVisible] = useState(() => {
    try {
      return !sessionStorage.getItem(INTRO_SESSION_KEY);
    } catch {
      return true;
    }
  });
  const [exiting, setExiting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const dismiss = () => {
    if (exiting) return;
    setExiting(true);
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setTimeout(() => setVisible(false), 520);
  };

  useEffect(() => {
    if (!visible) return;
    const autoTimer = setTimeout(() => {
      dismiss();
    }, 2400);
    return () => clearTimeout(autoTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      onClick={dismiss}
      role="presentation"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#040406] px-6 text-center select-none transition-all duration-500 ease-out ${
        exiting ? 'pointer-events-none scale-105 opacity-0' : 'opacity-100'
      }`}
    >
      {/* Ambient expanding crimson spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[420px] w-[420px] rounded-full bg-cinema-red/25 blur-[120px] intro-bloom sm:h-[620px] sm:w-[620px]"
      />

      {/* Cinematic horizontal flare sweep */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-gradient-to-r from-transparent via-cinema-red to-transparent opacity-0 intro-flare"
      />

      {/* Main Intro Content */}
      <div className="relative z-10 flex flex-col items-center">
        {/* Brand Emblem + Wordmark */}
        <div className="intro-logo flex flex-col items-center">
          <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FF2A35] via-[#E50914] to-[#7F040B] shadow-[0_0_55px_rgba(229,9,20,0.65)] sm:h-20 sm:w-20">
            <svg viewBox="0 0 32 32" className="h-9 w-9 sm:h-11 sm:w-11" fill="none" aria-hidden="true">
              <circle cx="9.5" cy="16" r="2.75" fill="#FFFFFF" fillOpacity="0.95" />
              <path d="M14.5 9.2 L25.5 16 L14.5 22.8 Z" fill="#FFFFFF" />
            </svg>
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-2xl ring-1 ring-white/25"
            />
          </div>

          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-6xl">
            Cine<span className="bg-gradient-to-r from-[#FF3B45] to-[#B20710] bg-clip-text text-transparent">Sync</span>
          </h1>
          <p className="mt-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.38em] text-zinc-400 sm:text-xs">
            Private Watch Party
          </p>
        </div>

        {/* Thin red divider line */}
        <div className="intro-line my-6 h-px w-28 bg-gradient-to-r from-transparent via-cinema-red to-transparent sm:w-40" />

        {/* Creator Signature Reveal */}
        <div className="intro-creator flex flex-col items-center">
          <div className="flex items-center gap-3 rounded-full border border-red-500/35 bg-gradient-to-r from-[#1b070b]/90 via-[#0e0e14]/90 to-[#1b070b]/90 px-4 py-2 shadow-[0_12px_40px_-8px_rgba(229,9,20,0.55)] backdrop-blur-xl">
            <div className="h-11 w-11 shrink-0 rounded-full bg-gradient-to-tr from-[#E50914] via-[#FF4D57] to-[#7A040A] p-[2px] shadow-[0_0_18px_rgba(229,9,20,0.55)]">
              <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#09090d]">
                {!imgFailed ? (
                  <img
                    src="/creator-photo.jpg"
                    alt="Aman Verma"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover object-center"
                  />
                ) : (
                  <span className="font-display text-sm font-extrabold text-white">AV</span>
                )}
              </div>
            </div>

            <div className="flex flex-col text-left leading-tight">
              <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.24em] text-red-300/85">
                Created by
              </span>
              <span className="inline-flex items-center gap-1.5 bg-gradient-to-r from-white via-zinc-50 to-red-200 bg-clip-text font-display text-base font-extrabold tracking-tight text-transparent sm:text-lg">
                Aman Verma
                <BadgeCheck className="h-4 w-4 shrink-0 text-cinema-red" />
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle tap-to-skip hint */}
      <span className="absolute bottom-7 font-mono text-[10px] uppercase tracking-[0.25em] text-zinc-600 safe-bottom">
        Tap to skip
      </span>
    </div>
  );
}
