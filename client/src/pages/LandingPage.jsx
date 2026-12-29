import { useState } from 'react';
import {
  ArrowRight,
  Lock,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
  Tv,
  Users,
  Zap,
  Globe2,
  AlertCircle,
  CheckCircle2,
  Link2,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo.jsx';
import CreatorBadge from '../components/CreatorBadge.jsx';
import {
  ROOM_CODE_REGEX,
  apiRequest,
  getOrCreateClientId,
  getSavedDisplayName,
  saveDisplayName,
} from '../lib/config.js';

export default function LandingPage({ onEnterRoom, initialCode = '', initialError = '', notify }) {
  const [mode, setMode] = useState(initialCode ? 'join' : 'create');
  const [displayName, setDisplayName] = useState(() => getSavedDisplayName());
  const [roomCode, setRoomCode] = useState(initialCode);
  const [maxUsers, setMaxUsers] = useState(2);
  const [approvalRequired, setApprovalRequired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError);

  const handleCodeChange = (value) => {
    const digitsOnly = value.replace(/\D/g, '').slice(0, 6);
    setRoomCode(digitsOnly);
    if (error) setError('');
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cleanName = displayName.trim() || 'Host';
      saveDisplayName(cleanName);
      const clientId = getOrCreateClientId();

      const { ok, data } = await apiRequest('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({ name: cleanName, clientId, maxUsers, approvalRequired }),
      });

      if (!ok || !data?.ok) {
        setError(data?.error || 'Could not create your private room. Please try again.');
        return;
      }

      notify?.(`Private room ${data.code} created`, 'success');
      onEnterRoom({ code: data.code, name: cleanName, clientId });
    } catch {
      setError('Unable to reach the CineSync server. Make sure the backend is running.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = async (e) => {
    e.preventDefault();
    setError('');

    const code = roomCode.trim();
    if (!ROOM_CODE_REGEX.test(code)) {
      setError('Please enter a valid 6-digit numeric room code.');
      return;
    }

    setLoading(true);
    try {
      const cleanName = displayName.trim() || 'Guest';
      saveDisplayName(cleanName);
      const clientId = getOrCreateClientId();

      const { ok, data } = await apiRequest(
        `/api/rooms/${code}?clientId=${encodeURIComponent(clientId)}`
      );

      if (!ok || !data?.ok) {
        setError(data?.message || data?.error || 'Unable to join that room.');
        return;
      }

      onEnterRoom({ code: data.code, name: cleanName, clientId });
    } catch {
      setError('Unable to reach the CineSync server. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden hero-vignette">
      {/* Ambient cinematic light orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-40 left-1/2 h-[480px] w-[780px] -translate-x-1/2 rounded-full bg-cinema-red/15 blur-[130px] animate-pulse-slow"
      />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 cinema-grain opacity-60" />

      {/* Top Navigation */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3.5 sm:px-8 sm:py-5 safe-top">
        <BrandLogo onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-zinc-300 sm:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            Private · Up to 10 Viewers
          </span>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              document.getElementById('room-panel')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="rounded-lg border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-white/25 hover:bg-white/10 sm:text-sm"
          >
            Join Room
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-16 pt-3 sm:px-8 sm:pb-20 sm:pt-14">
        <div className="grid items-center gap-7 lg:grid-cols-12 lg:gap-10">
          {/* Left Hero Copy */}
          <div className="lg:col-span-7 animate-fade-in">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-cinema-red/30 bg-cinema-red/10 px-3 py-1 text-[10px] font-semibold tracking-wide text-red-200 sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-xs">
              <Sparkles className="h-3 w-3 text-cinema-red sm:h-3.5 sm:w-3.5" />
              PRIVATE WATCH PARTY · UP TO 10 VIEWERS
            </div>

            <h1 className="mt-4 font-display text-[32px] font-extrabold leading-[1.08] tracking-tight text-white sm:mt-6 sm:text-6xl sm:leading-[1.05]">
              Movie night,{' '}
              <span className="bg-gradient-to-r from-[#FF3B45] via-[#E50914] to-[#B20710] bg-clip-text text-transparent">
                perfectly in sync
              </span>{' '}
              together.
            </h1>

            <p className="mt-3 max-w-xl text-sm leading-relaxed text-zinc-400 sm:mt-5 sm:text-lg">
              Create an invite-only screening room for 2 to 10 people with full host controls. Share
              direct MP4/WebM links, YouTube videos, or live screen share with audio—approve guests,
              lock rooms, and kick anyone anytime.
            </p>

            {/* Quick trust indicators */}
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-zinc-300 sm:mt-8 sm:gap-5 sm:text-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-cinema-red" />
                <span>6-digit private code</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-cinema-red" />
                <span>WebSocket sync</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-cinema-red" />
                <span>Desktop, iOS & Android</span>
              </div>
            </div>

            {/* Creator Signature on Hero */}
            <div className="mt-5 sm:mt-7">
              <CreatorBadge variant="pill" />
            </div>
          </div>

          {/* Right Action Panel */}
          <div id="room-panel" className="lg:col-span-5 animate-slide-up">
            <div className="glass-panel rounded-2xl p-4 shadow-card sm:p-7">
              {/* Mode Switcher */}
              <div
                className="grid grid-cols-2 rounded-xl bg-black/50 p-1 border border-white/[0.06]"
                role="tablist"
                aria-label="Room actions"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'create'}
                  onClick={() => {
                    setMode('create');
                    setError('');
                  }}
                  className={`rounded-lg py-2.5 text-sm font-semibold transition ${
                    mode === 'create'
                      ? 'bg-cinema-elevated text-white shadow-sm ring-1 ring-white/10'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Create Room
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'join'}
                  onClick={() => {
                    setMode('join');
                    setError('');
                  }}
                  className={`rounded-lg py-2.5 text-sm font-semibold transition ${
                    mode === 'join'
                      ? 'bg-cinema-elevated text-white shadow-sm ring-1 ring-white/10'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Join Room
                </button>
              </div>

              {mode === 'create' ? (
                <form onSubmit={handleCreateRoom} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="create-name"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
                    >
                      Your Display Name
                    </label>
                    <input
                      id="create-name"
                      type="text"
                      maxLength={28}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Alex"
                      autoComplete="nickname"
                      className="w-full rounded-xl border border-white/10 bg-black/50 px-4 py-3 text-base text-white placeholder-zinc-500 transition focus:border-cinema-red/70 focus:outline-none focus:ring-2 focus:ring-cinema-red/25 sm:text-sm"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                        Room Size (Max Viewers)
                      </span>
                      <span className="font-mono text-xs font-semibold text-cinema-red">
                        {maxUsers} {maxUsers === 2 ? '(Duo)' : 'viewers'}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[2, 4, 6, 8, 10].map((size) => (
                        <button
                          key={size}
                          type="button"
                          onClick={() => setMaxUsers(size)}
                          className={`rounded-xl border py-2.5 font-mono text-xs font-bold transition ${
                            maxUsers === size
                              ? 'border-cinema-red bg-cinema-red/20 text-white ring-1 ring-cinema-red/40'
                              : 'border-white/10 bg-black/40 text-zinc-400 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setApprovalRequired((prev) => !prev)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      approvalRequired
                        ? 'border-cinema-red/45 bg-cinema-red/10'
                        : 'border-white/[0.08] bg-white/[0.025] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 pr-2">
                      <Lock className={`h-4 w-4 shrink-0 ${approvalRequired ? 'text-cinema-red' : 'text-zinc-500'}`} />
                      <div>
                        <p className="text-xs font-semibold text-zinc-100">Host Approval Lobby</p>
                        <p className="text-[11px] text-zinc-400">
                          Accept or reject guests before they enter
                        </p>
                      </div>
                    </div>
                    <span
                      className={`relative h-5 w-9 shrink-0 rounded-full transition ${
                        approvalRequired ? 'bg-cinema-red' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                          approvalRequired ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </button>

                  {error && (
                    <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="cinema-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold text-white"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Creating Private Room…
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4 fill-current" />
                        Create Private Room
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinRoom} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="join-code"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
                    >
                      6-Digit Room Code
                    </label>
                    <input
                      id="join-code"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      value={roomCode}
                      onChange={(e) => handleCodeChange(e.target.value)}
                      placeholder="000000"
                      autoComplete="one-time-code"
                      className="w-full rounded-xl border border-white/10 bg-black/60 px-4 py-3.5 text-center font-mono text-2xl font-bold tracking-[0.42em] text-white placeholder-zinc-600 transition focus:border-cinema-red/70 focus:outline-none focus:ring-2 focus:ring-cinema-red/25"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="join-name"
                      className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
                    >
                      Your Display Name
                    </label>
                    <input
                      id="join-name"
                      type="text"
                      maxLength={28}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Sam"
                      autoComplete="nickname"
                      className="w-full rounded-xl border border-white/10 bg-black/50 px-4 py-3 text-base text-white placeholder-zinc-500 transition focus:border-cinema-red/70 focus:outline-none focus:ring-2 focus:ring-cinema-red/25 sm:text-sm"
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
                    disabled={loading || roomCode.length !== 6}
                    className="cinema-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold text-white"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Joining Room…
                      </>
                    ) : (
                      <>
                        Join Watch Party
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Feature Cards */}
        <section className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Users,
              title: 'Strictly Two Seats',
              desc: 'Every room enforces a hard 2-viewer limit server-side. Any third connection is politely rejected.',
            },
            {
              icon: Zap,
              title: 'Loop-Free Sync',
              desc: 'Versioned WebSocket events with drift correction keep play, pause, and seeks aligned with zero echo loops.',
            },
            {
              icon: Tv,
              title: 'Universal Player',
              desc: 'Stream direct MP4/WebM files in HTML5, YouTube embeds, or permitted third-party players seamlessly.',
            },
            {
              icon: ShieldCheck,
              title: 'Zero Directory',
              desc: 'No public room lists or discovery feeds. Your screening stays reachable solely via its 6-digit code.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="group rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 transition duration-200 hover:border-cinema-red/35 hover:bg-white/[0.04]"
              >
                <div className="mb-3.5 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cinema-red/12 text-cinema-red ring-1 ring-cinema-red/25 transition group-hover:bg-cinema-red/20">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-bold text-white">{item.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{item.desc}</p>
              </div>
            );
          })}
        </section>

        {/* How it works strip */}
        <section className="mt-16 rounded-2xl border border-white/[0.07] bg-cinema-surface/60 p-6 sm:p-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-cinema-red">
                How It Works
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-white">
                Start watching in 10 seconds
              </h2>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Globe2 className="h-3.5 w-3.5 text-zinc-500" />
              Works on desktop, iPhone Safari, and Android Chrome
            </div>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Create your private room',
                desc: 'Tap Create Private Room to generate a cryptographically random 6-digit code.',
                icon: Lock,
              },
              {
                step: '02',
                title: 'Share the invite link',
                desc: 'Send the code or one-tap invite link to your partner. A second seat unlocks instantly.',
                icon: Link2,
              },
              {
                step: '03',
                title: 'Paste a URL & hit play',
                desc: 'Drop a direct MP4/WebM URL, YouTube video, or supported embed and watch together live.',
                icon: Play,
              },
            ].map((item) => (
              <div
                key={item.step}
                className="relative rounded-xl border border-white/[0.06] bg-black/35 p-5"
              >
                <span className="font-mono text-xs font-bold tracking-wider text-cinema-red">
                  {item.step}
                </span>
                <h3 className="mt-2 font-display text-base font-semibold text-white">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-white/[0.06] pt-7 text-xs text-zinc-500 sm:flex-row">
          <div className="flex flex-col items-center gap-3 sm:items-start">
            <CreatorBadge variant="featured" />
            <div className="flex items-center gap-2 text-zinc-400">
              <span className="font-display font-semibold text-zinc-200">CineSync</span>
              <span>·</span>
              <span>Private watch party platform</span>
            </div>
          </div>
          <p className="text-center sm:text-right">
            Respects DRM, authentication, and third-party embedding policies.
          </p>
        </footer>
      </main>
    </div>
  );
}
