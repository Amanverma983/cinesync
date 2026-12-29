export default function BrandLogo({ size = 'md', onClick, compactMobile = false }) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const textSize = size === 'sm' ? 'text-base sm:text-lg' : 'text-xl';

  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-2 focus:outline-none sm:gap-2.5"
      aria-label="CineSync Home"
    >
      <span
        className={`${iconSize} relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#FF2A35] via-[#E50914] to-[#8A040B] shadow-red-sm transition-transform duration-200 group-hover:scale-105`}
      >
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
          <circle cx="9.5" cy="16" r="2.75" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M14.5 9.2 L25.5 16 L14.5 22.8 Z" fill="#FFFFFF" />
        </svg>
      </span>
      <span
        className={`${textSize} font-display font-bold tracking-tight text-white ${
          compactMobile ? 'hidden min-[430px]:inline' : ''
        }`}
      >
        Cine<span className="text-cinema-red">Sync</span>
      </span>
    </button>
  );
}
