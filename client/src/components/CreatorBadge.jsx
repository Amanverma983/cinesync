import { useState } from 'react';
import { createPortal } from 'react-dom';
import { BadgeCheck, Film, Sparkles, X } from 'lucide-react';

export default function CreatorBadge({ variant = 'pill', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const [showCard, setShowCard] = useState(false);

  const isFeatured = variant === 'featured';

  return (
    <>
      <button
        type="button"
        onClick={() => setShowCard(true)}
        title="Created by Aman Verma"
        className={`group relative inline-flex items-center gap-3 overflow-hidden rounded-full border border-red-500/30 bg-gradient-to-r from-[#1d070b]/95 via-[#0f0f15]/95 to-[#1d070b]/95 shadow-[0_10px_32px_-8px_rgba(229,9,20,0.52)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:border-cinema-red/70 hover:shadow-[0_14px_40px_-6px_rgba(229,9,20,0.72)] active:scale-95 ${
          isFeatured ? 'px-4 py-2 sm:px-5 sm:py-2.5' : 'px-3 py-1.5'
        } ${className}`}
      >
        {/* Subtle gloss highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-400/60 to-transparent"
        />

        {/* Creator Avatar Photo with crimson neon ring */}
        <div
          className={`relative shrink-0 rounded-full bg-gradient-to-tr from-[#E50914] via-[#FF4D57] to-[#7A040A] p-[2px] shadow-[0_0_16px_rgba(229,9,20,0.45)] ${
            isFeatured ? 'h-12 w-12 sm:h-14 sm:w-14' : 'h-9 w-9'
          }`}
        >
          <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#09090d]">
            {!imgFailed ? (
              <img
                src="/creator-photo.jpg"
                alt="Aman Verma"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-110"
              />
            ) : (
              <span
                className={`font-display font-extrabold tracking-tight text-white ${
                  isFeatured ? 'text-sm sm:text-base' : 'text-[11px]'
                }`}
              >
                AV
              </span>
            )}
          </div>
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-[#0a0a0f] bg-cinema-red"
          >
            <Sparkles className="h-2 w-2 text-white" />
          </span>
        </div>

        {/* Stylish Creator Typography */}
        <div className="flex flex-col text-left leading-tight">
          <span
            className={`font-mono font-semibold uppercase tracking-[0.22em] text-red-300/80 ${
              isFeatured ? 'text-[9px] sm:text-[10px]' : 'text-[8px]'
            }`}
          >
            Created by
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`bg-gradient-to-r from-white via-zinc-50 to-red-200 bg-clip-text font-display font-extrabold tracking-tight text-transparent ${
                isFeatured ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
              }`}
            >
              Aman Verma
            </span>
            <BadgeCheck
              className={`shrink-0 text-cinema-red ${isFeatured ? 'h-4 w-4' : 'h-3.5 w-3.5'}`}
            />
          </span>
        </div>
      </button>

      {/* Click-to-expand sleek Creator Profile Card */}
      {showCard &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in-fast"
            onClick={() => setShowCard(false)}
          >
            <div
              className="relative w-full max-w-xs overflow-hidden rounded-3xl border border-red-500/35 bg-gradient-to-b from-[#1a0a0e] via-[#0d0d13] to-[#08080c] p-6 text-center shadow-[0_24px_80px_-10px_rgba(229,9,20,0.5)] animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setShowCard(false)}
                aria-label="Close creator card"
                className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-zinc-300 transition hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>

              {/* Ambient glow behind portrait */}
              <div
                aria-hidden="true"
                className="pointer-events-none mx-auto -mt-2 h-0 w-0 shadow-[0_55px_90px_45px_rgba(229,9,20,0.35)]"
              />

              <div className="relative mx-auto h-32 w-32 rounded-full bg-gradient-to-tr from-[#E50914] via-[#FF4D57] to-[#7A040A] p-[3px] shadow-[0_0_35px_rgba(229,9,20,0.5)]">
                <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#09090d]">
                  {!imgFailed ? (
                    <img
                      src="/creator-photo.jpg"
                      alt="Aman Verma"
                      className="h-full w-full object-cover object-center"
                    />
                  ) : (
                    <span className="font-display text-3xl font-extrabold text-white">AV</span>
                  )}
                </div>
              </div>

              <div className="mt-4 inline-flex items-center gap-1 rounded-full border border-cinema-red/35 bg-cinema-red/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-red-200">
                <Film className="h-3 w-3 text-cinema-red" />
                Creator &amp; Developer
              </div>

              <h3 className="mt-2.5 inline-flex items-center justify-center gap-1.5 font-display text-2xl font-extrabold tracking-tight text-white">
                Aman Verma
                <BadgeCheck className="h-5 w-5 text-cinema-red" />
              </h3>

              <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                Built <span className="font-semibold text-white">CineSync</span> — a private watch
                party experience crafted for real-time movie nights, voice calls, and live chat.
              </p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
