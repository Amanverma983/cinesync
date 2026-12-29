import { useState } from 'react';
import {
  AlertCircle,
  Film,
  Globe,
  Link2,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { SAMPLE_MEDIA, apiRequest } from '../lib/config.js';

export default function MediaModal({ isOpen, onClose, onSelectMedia }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const inspectAndLoad = async (rawUrl) => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) {
      setError('Please paste a video or website URL.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const { ok, data } = await apiRequest('/api/media/inspect', {
        method: 'POST',
        body: JSON.stringify({ url: trimmed }),
      });

      if (!ok || !data?.ok) {
        setError(data?.error || 'Could not inspect that URL.');
        return;
      }

      onSelectMedia(data);
      setUrl('');
      onClose();
    } catch {
      setError('Unable to reach the server to inspect that URL.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    inspectAndLoad(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-md animate-fade-in-fast sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-panel relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl p-5 pb-7 shadow-card animate-slide-up sm:rounded-2xl sm:p-6 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Load Media URL</h2>
            <p className="mt-1 text-xs text-zinc-400 sm:text-sm">
              Paste a direct MP4/WebM URL, YouTube link, Vimeo link, or embeddable site.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <div className="relative">
            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              autoFocus
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (error) setError('');
              }}
              placeholder="https://example.com/movie.mp4 or YouTube URL"
              className="w-full rounded-xl border border-white/12 bg-black/60 py-3 pl-10 pr-4 text-base text-white placeholder-zinc-500 transition focus:border-cinema-red/70 focus:outline-none focus:ring-2 focus:ring-cinema-red/25 sm:text-sm"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="cinema-btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Inspecting Media Source…
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                Load & Sync for Both Viewers
              </>
            )}
          </button>
        </form>

        {/* Quick open-license sample library */}
        <div className="mt-6">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-cinema-red" />
            Try Open-License Sample Videos
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {SAMPLE_MEDIA.map((sample) => (
              <button
                key={sample.url}
                type="button"
                disabled={loading}
                onClick={() => inspectAndLoad(sample.url)}
                className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-left transition hover:border-cinema-red/40 hover:bg-white/[0.06] disabled:opacity-50"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cinema-red/15 text-cinema-red">
                  <Film className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{sample.label}</p>
                  <p className="truncate text-[11px] text-zinc-400">{sample.tag}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Compatibility notice */}
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-black/40 p-3 text-[11px] leading-relaxed text-zinc-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
          <div>
            <span className="font-semibold text-zinc-300">Works best with:</span> Direct MP4/WebM,
            YouTube, Dropbox links, and Google Drive videos (&ldquo;Anyone with the link&rdquo;).{' '}
            <Globe className="inline h-3 w-3 text-zinc-500" /> Sites that block iframe embedding or
            use DRM (Netflix, Prime, Hotstar, etc.) cannot be played inside CineSync.
          </div>
        </div>
      </div>
    </div>
  );
}
