import { useState } from 'react';
import { Sparkles } from 'lucide-react';

export default function CreatorBadge({ variant = 'pill', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);

  const isFeatured = variant === 'featured';

  return (
    <div
      className={`group inline-flex items-center gap-3 rounded-full border border-white/12 bg-gradient-to-r from-[#17090c]/95 via-[#101016]/95 to-[#17090c]/95 shadow-[0_10px_30px_-10px_rgba(229,9,20,0.45)] backdrop-blur-xl transition duration-300 hover:border-cinema-red/50 hover:shadow-[0_12px_36px_-8px_rgba(229,9,20,0.65)] ${
        isFeatured ? 'px-4 py-2 sm:px-5 sm:py-2.5' : 'px-3 py-1.5'
      } ${className}`}
    >
      {/* Creator Photo with stylish crimson ring & AV monogram fallback */}
      <div
        className={`relative shrink-0 rounded-full bg-gradient-to-tr from-[#E50914] via-[#FF3B45] to-[#8A040B] p-[2px] shadow-red-sm ${
          isFeatured ? 'h-11 w-11 sm:h-12 sm:w-12' : 'h-8 w-8'
        }`}
      >
        <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#0b0b10]">
          {!imgFailed ? (
            <img
              src="/creator-photo.jpg"
              alt="Aman Verma"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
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

      {/* Stylish Name Credit */}
      <div className="flex flex-col text-left leading-tight">
        <span
          className={`font-mono uppercase tracking-[0.22em] text-zinc-400 ${
            isFeatured ? 'text-[9px] sm:text-[10px]' : 'text-[8px]'
          }`}
        >
          Created by
        </span>
        <span
          className={`bg-gradient-to-r from-white via-zinc-100 to-red-200 bg-clip-text font-display font-extrabold tracking-tight text-transparent ${
            isFeatured ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
          }`}
        >
          Aman Verma
        </span>
      </div>
    </div>
  );
}
