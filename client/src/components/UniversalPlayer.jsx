import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Film,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Volume2,
  VolumeX,
  Info,
} from 'lucide-react';
import { formatTime } from '../lib/config.js';
import YouTubeSyncPlayer from './YouTubeSyncPlayer.jsx';

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

export default function UniversalPlayer({
  media,
  remoteCommand,
  onUserAction,
  onHeartbeat,
  onRequestSync,
  onOpenMediaModal,
  getExpectedTime,
  reactions = [],
  renderFullscreenOverlay,
  onFullscreenChange,
}) {
  const wrapperRef = useRef(null);
  const videoRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const suppressUntilRef = useRef(0);
  const lastCommandIdRef = useRef(null);
  const lastHeartbeatRef = useRef(0);
  const seekingRef = useRef(false);
  const pendingPlaybackRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [mediaError, setMediaError] = useState(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [autoMutedForSync, setAutoMutedForSync] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [showRateMenu, setShowRateMenu] = useState(false);
  const [embedNoticeDismissed, setEmbedNoticeDismissed] = useState(false);

  useEffect(() => {
    setMediaError(null);
    setAutoplayBlocked(false);
    setAutoMutedForSync(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setIsPlaying(false);
    setIsBuffering(false);
    setEmbedNoticeDismissed(false);
    lastCommandIdRef.current = null;
    pendingPlaybackRef.current = null;
  }, [media?.sourceUrl]);

  // Fullscreen change listener
  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      setIsFullscreen(fs);
      onFullscreenChange?.(fs);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [onFullscreenChange]);

  const revealControls = useCallback(() => {
    setShowControls(true);
    clearTimeout(hideControlsTimerRef.current);
    if (isPlaying) {
      hideControlsTimerRef.current = setTimeout(() => {
        setShowControls(false);
        setShowRateMenu(false);
      }, 2800);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying) {
      setShowControls(true);
      clearTimeout(hideControlsTimerRef.current);
    }
  }, [isPlaying]);

  useEffect(() => () => clearTimeout(hideControlsTimerRef.current), []);

  // Safely apply remote playback state to HTML5 <video> without triggering echo loops
  const applyPlaybackToVideo = useCallback(
    async (playback, mode = 'sync') => {
      const video = videoRef.current;
      if (!video || !playback) return;

      const targetTime = getExpectedTime(playback);
      const clampedTarget =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.min(targetTime, Math.max(0, video.duration - 0.1))
          : Math.max(0, targetTime);

      const drift = Math.abs(video.currentTime - clampedTarget);

      if (mode === 'drift') {
        if (drift > 1.8 && !seekingRef.current) {
          suppressUntilRef.current = Date.now() + 650;
          try {
            video.currentTime = clampedTarget;
            setCurrentTime(clampedTarget);
          } catch {
            // Video metadata not ready yet
          }
        }
        return;
      }

      suppressUntilRef.current = Date.now() + 1200;

      if (
        typeof playback.playbackRate === 'number' &&
        Math.abs(video.playbackRate - playback.playbackRate) > 0.01
      ) {
        video.playbackRate = playback.playbackRate;
        setPlaybackRate(playback.playbackRate);
      }

      if (video.readyState < 1) {
        // Metadata not loaded yet on mobile network — queue and apply in onLoadedMetadata
        pendingPlaybackRef.current = playback;
      } else if (drift > 0.65 || mode === 'initial') {
        try {
          video.currentTime = clampedTarget;
          setCurrentTime(clampedTarget);
        } catch {
          pendingPlaybackRef.current = playback;
        }
      }

      if (playback.isPlaying) {
        try {
          await video.play();
          setAutoplayBlocked(false);
        } catch {
          // Mobile browsers (iOS Safari / Android Chrome) block unmuted autoplay until first tap.
          // Fall back to muted autoplay so the video STILL starts playing in sync automatically!
          try {
            video.muted = true;
            setIsMuted(true);
            suppressUntilRef.current = Date.now() + 1200;
            await video.play();
            setAutoplayBlocked(false);
            setAutoMutedForSync(true);
          } catch {
            // Even muted autoplay blocked (e.g. Low Power Mode) — show one-tap sync button
            setAutoplayBlocked(true);
          }
        }
      } else {
        setAutoplayBlocked(false);
        if (!video.paused) {
          video.pause();
        }
      }
    },
    [getExpectedTime]
  );

  // React to incoming remote commands
  useEffect(() => {
    if (!media || media.type !== 'direct') return;
    if (!remoteCommand || remoteCommand.id === lastCommandIdRef.current) return;
    lastCommandIdRef.current = remoteCommand.id;
    applyPlaybackToVideo(remoteCommand.playback, remoteCommand.mode);
  }, [media, remoteCommand, applyPlaybackToVideo]);

  // Local user controls
  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video || mediaError) return;
    revealControls();
    setAutoplayBlocked(false);
    setAudioUnlocked(true);
    setAutoMutedForSync(false);

    suppressUntilRef.current = Date.now() + 350;
    if (video.paused || video.ended) {
      try {
        await video.play();
        onUserAction?.({
          action: 'play',
          currentTime: video.currentTime,
          isPlaying: true,
          playbackRate: video.playbackRate,
        });
      } catch {
        setMediaError('Playback could not start. The media source may require permission or be unsupported.');
      }
    } else {
      video.pause();
      onUserAction?.({
        action: 'pause',
        currentTime: video.currentTime,
        isPlaying: false,
        playbackRate: video.playbackRate,
      });
    }
  }, [mediaError, onUserAction, revealControls]);

  const unlockAudioAndSync = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setAudioUnlocked(true);
    setAutoplayBlocked(false);
    setAutoMutedForSync(false);
    video.muted = false;
    if (video.volume === 0) video.volume = 1;
    setVolume(video.volume);
    setIsMuted(false);

    const latestPlayback = remoteCommand?.playback;
    if (latestPlayback?.isPlaying) {
      suppressUntilRef.current = Date.now() + 1000;
      const target = getExpectedTime(latestPlayback);
      if (Number.isFinite(target) && Math.abs(video.currentTime - target) > 0.65) {
        try {
          video.currentTime = target;
          setCurrentTime(target);
        } catch {
          // ignore if metadata pending
        }
      }
      try {
        await video.play();
      } catch {
        // Fallback if still restricted
      }
      onRequestSync?.();
    } else {
      // Prime HTML5 video element with a user gesture so future remote plays include full sound!
      suppressUntilRef.current = Date.now() + 700;
      try {
        await video.play();
        video.pause();
      } catch {
        // ignore
      }
      onRequestSync?.();
    }
  }, [remoteCommand, getExpectedTime, onRequestSync]);

  const seekBy = useCallback(
    (delta) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      revealControls();
      const target = Math.max(0, Math.min(video.duration, video.currentTime + delta));
      suppressUntilRef.current = Date.now() + 450;
      video.currentTime = target;
      setCurrentTime(target);
      onUserAction?.({
        action: 'seek',
        currentTime: target,
        isPlaying: !video.paused,
        playbackRate: video.playbackRate,
      });
    },
    [onUserAction, revealControls]
  );

  const handleProgressSeek = (e) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const target = ratio * duration;
    suppressUntilRef.current = Date.now() + 500;
    video.currentTime = target;
    setCurrentTime(target);
    onUserAction?.({
      action: 'seek',
      currentTime: target,
      isPlaying: !video.paused,
      playbackRate: video.playbackRate,
    });
  };

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) {
        video.volume = 0.7;
        setVolume(0.7);
      }
      setIsMuted(false);
    } else {
      video.muted = true;
      setIsMuted(true);
    }
  }, []);

  const handleVolumeChange = (e) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Number(e.target.value);
    video.volume = next;
    video.muted = next === 0;
    setVolume(next);
    setIsMuted(next === 0);
  };

  const handleRateChange = (rate) => {
    const video = videoRef.current;
    if (!video) return;
    suppressUntilRef.current = Date.now() + 400;
    video.playbackRate = rate;
    setPlaybackRate(rate);
    setShowRateMenu(false);
    onUserAction?.({
      action: 'rate',
      currentTime: video.currentTime,
      isPlaying: !video.paused,
      playbackRate: rate,
    });
  };

  const toggleFullscreen = useCallback(async () => {
    const container = wrapperRef.current;
    const video = videoRef.current;
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else if (container?.requestFullscreen) {
        await container.requestFullscreen();
      } else if (container?.webkitRequestFullscreen) {
        await container.webkitRequestFullscreen();
      } else if (video?.webkitEnterFullscreen) {
        // iPhone Safari native video fullscreen fallback
        video.webkitEnterFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  const togglePip = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP failures
    }
  };

  // Toggle controls on touch tap while playing (desktop click still plays/pauses)
  const handleVideoSurfaceClick = () => {
    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    if (isCoarsePointer && isPlaying) {
      if (showControls) {
        clearTimeout(hideControlsTimerRef.current);
        setShowControls(false);
        setShowRateMenu(false);
      } else {
        revealControls();
      }
      return;
    }
    togglePlay();
  };

  // Keyboard shortcuts for direct HTML5 player
  useEffect(() => {
    if (media?.type !== 'direct') return;
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) {
        return;
      }
      if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [media?.type, togglePlay, seekBy, toggleMute, toggleFullscreen]);

  // Empty cinema state (grows naturally on narrow phones so icon & button are never clipped)
  if (!media) {
    return (
      <div className="relative flex min-h-[240px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0a0a0f] px-5 py-7 text-center shadow-card sm:min-h-0 sm:aspect-video sm:px-6 sm:py-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(229,9,20,0.14),transparent_65%)]"
        />
        <div className="relative z-10 flex flex-col items-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-cinema-red/12 text-cinema-red ring-1 ring-cinema-red/30 sm:mb-4 sm:h-16 sm:w-16">
            <Film className="h-6 w-6 sm:h-8 sm:w-8" />
          </div>
          <h2 className="font-display text-lg font-bold text-white sm:text-2xl">
            Your Private Theater is Ready
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400 sm:mt-2 sm:text-sm">
            Paste a direct <span className="text-zinc-200">MP4 / WebM</span> link, a{' '}
            <span className="text-zinc-200">YouTube</span> video, or an embeddable URL to start
            watching together in real time.
          </p>
          <button
            type="button"
            onClick={onOpenMediaModal}
            className="cinema-btn-primary mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white sm:mt-6 sm:py-3"
          >
            <Play className="h-4 w-4 fill-current" />
            Load Video URL
          </button>
        </div>
      </div>
    );
  }

  // Unsupported / DRM / Embed-blocked state (never clips text or action buttons on mobile)
  if (media.embedBlocked || media.type === 'unsupported' || media.type === 'embed-blocked') {
    return (
      <div className="relative flex min-h-[240px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-red-500/30 bg-[#10080a] px-5 py-7 text-center shadow-card sm:min-h-0 sm:aspect-video sm:px-6 sm:py-8">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400 ring-1 ring-red-500/25 sm:mb-4 sm:h-14 sm:w-14">
          <ShieldAlert className="h-6 w-6 sm:h-7 sm:w-7" />
        </div>
        <h3 className="font-display text-base font-bold text-white sm:text-xl">
          Embedding Not Permitted
        </h3>
        <p className="mt-2 max-w-lg text-xs leading-relaxed text-zinc-300 sm:text-sm">
          {media.message ||
            'This website restricts embedding or uses DRM/authentication that CineSync does not bypass.'}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:mt-6 sm:gap-3">
          <a
            href={media.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10"
          >
            Open Source Page <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onOpenMediaModal}
            className="cinema-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold text-white"
          >
            Choose Compatible URL
          </button>
        </div>
      </div>
    );
  }

  const renderReactions = () => (
    <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex justify-end overflow-hidden px-6 h-40">
      <div className="relative w-24 h-full">
        {reactions.map((r, idx) => (
          <div
            key={r.id}
            style={{ right: `${(idx % 3) * 20}px` }}
            className="absolute bottom-0 flex flex-col items-center animate-reaction-float"
          >
            <span className="text-3xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]">{r.emoji}</span>
          </div>
        ))}
      </div>
    </div>
  );

  // YouTube embed with official IFrame API sync
  if (media.type === 'youtube' && media.videoId) {
    return (
      <div className="relative">
        <YouTubeSyncPlayer
          media={media}
          remoteCommand={remoteCommand}
          onUserAction={onUserAction}
          onHeartbeat={onHeartbeat}
          onLoadAnother={onOpenMediaModal}
          getExpectedTime={getExpectedTime}
        />
        {renderReactions()}
      </div>
    );
  }

  // Vimeo or general website iframe embed
  if (media.type === 'vimeo' || media.type === 'embed') {
    return (
      <div className="relative space-y-2.5">
        {!embedNoticeDismissed && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-950/30 px-3.5 py-2 text-xs text-amber-100">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                {media.message ||
                  'External website embed loaded. Cross-origin embeds may limit automatic sync or block framing.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={media.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-amber-400/30 px-2 py-1 font-medium text-amber-100 transition hover:bg-amber-500/20"
              >
                Open Tab <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => setEmbedNoticeDismissed(true)}
                className="rounded-md px-2 py-1 text-amber-200/80 hover:bg-white/10 hover:text-white"
              >
                Hide
              </button>
            </div>
          </div>
        )}

        <div className="relative h-[52dvh] min-h-[260px] max-h-[420px] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-black shadow-card sm:h-auto sm:min-h-0 sm:max-h-none sm:aspect-video">
          <iframe
            src={media.embedUrl || media.sourceUrl}
            title={media.title || 'Embedded media'}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
          {renderReactions()}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 text-[11px] text-zinc-400 sm:px-0">
          <span>
            If the screen stays blank, that website does not allow embedding.
          </span>
          <button
            type="button"
            onClick={onOpenMediaModal}
            className="font-semibold text-cinema-red underline decoration-cinema-red/50 underline-offset-2 hover:text-red-300"
          >
            Try MP4 / YouTube / Drive
          </button>
        </div>
      </div>
    );
  }

  // Direct HTML5 Video Player with custom cinematic controls & loop-free real-time sync
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={wrapperRef}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      onMouseLeave={() => isPlaying && setShowControls(false)}
      className="group relative aspect-video w-full select-none overflow-hidden rounded-2xl border border-white/[0.08] bg-black shadow-card"
    >
      <video
        ref={videoRef}
        src={media.embedUrl || media.sourceUrl}
        playsInline
        preload="metadata"
        className="h-full w-full cursor-pointer object-contain bg-black"
        onClick={handleVideoSurfaceClick}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setDuration(v.duration || 0);
          setMediaError(null);
          const pending = pendingPlaybackRef.current;
          pendingPlaybackRef.current = null;
          if (pending) {
            applyPlaybackToVideo(pending, 'initial');
          } else if (remoteCommand?.playback) {
            applyPlaybackToVideo(remoteCommand.playback, 'initial');
          } else {
            onRequestSync?.();
          }
        }}
        onPlay={() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
          if (Date.now() < suppressUntilRef.current) return;
          const v = videoRef.current;
          if (!v) return;
          onUserAction?.({
            action: 'play',
            currentTime: v.currentTime,
            isPlaying: true,
            playbackRate: v.playbackRate,
          });
        }}
        onPause={() => {
          setIsPlaying(false);
          if (Date.now() < suppressUntilRef.current) return;
          const v = videoRef.current;
          if (!v || v.ended) return;
          onUserAction?.({
            action: 'pause',
            currentTime: v.currentTime,
            isPlaying: false,
            playbackRate: v.playbackRate,
          });
        }}
        onSeeking={() => {
          seekingRef.current = true;
        }}
        onSeeked={() => {
          seekingRef.current = false;
          if (Date.now() < suppressUntilRef.current) return;
          const v = videoRef.current;
          if (!v) return;
          onUserAction?.({
            action: 'seek',
            currentTime: v.currentTime,
            isPlaying: !v.paused,
            playbackRate: v.playbackRate,
          });
        }}
        onEnded={() => {
          setIsPlaying(false);
          if (Date.now() < suppressUntilRef.current) return;
          const v = videoRef.current;
          onUserAction?.({
            action: 'ended',
            currentTime: v?.duration || 0,
            isPlaying: false,
          });
        }}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrentTime(v.currentTime);
          if (v.buffered.length > 0) {
            setBufferedEnd(v.buffered.end(v.buffered.length - 1));
          }
          // Subtle drift heartbeat every ~5 seconds while playing
          const now = Date.now();
          if (!v.paused && now - lastHeartbeatRef.current > 5000 && now > suppressUntilRef.current) {
            lastHeartbeatRef.current = now;
            onHeartbeat?.({ currentTime: v.currentTime, isPlaying: true });
          }
        }}
        onError={() => {
          setIsBuffering(false);
          setIsPlaying(false);
          setMediaError(
            'Unable to load this video stream. The URL may have expired, blocked cross-origin playback, or used an unsupported codec.'
          );
        }}
      />

      {renderReactions()}

      {/* Buffering Spinner */}
      {isBuffering && !mediaError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-black/65 backdrop-blur-md">
            <Loader2 className="h-7 w-7 animate-spin text-cinema-red" />
          </div>
        </div>
      )}

      {/* Center Play Overlay when paused */}
      {!isPlaying && !isBuffering && !mediaError && !autoplayBlocked && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-cinema-red/90 text-white shadow-red-glow transition duration-200 hover:scale-105 hover:bg-cinema-red sm:h-20 sm:w-20"
        >
          <Play className="ml-1 h-7 w-7 fill-current sm:h-9 sm:w-9" />
        </button>
      )}

      {/* Browser Autoplay Policy Prompt */}
      {autoplayBlocked && !mediaError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center overflow-y-auto bg-black/75 px-4 py-3 text-center backdrop-blur-sm sm:px-6">
          <p className="font-display text-sm font-bold text-white sm:text-lg">
            Playback is Ready to Sync
          </p>
          <p className="mt-1 max-w-sm text-[11px] text-zinc-300 sm:mt-1.5 sm:text-xs">
            Your phone blocked autoplay. Tap once to jump into sync with your partner.
          </p>
          <button
            type="button"
            onClick={async () => {
              setAutoplayBlocked(false);
              setAutoMutedForSync(false);
              onRequestSync?.();
              const v = videoRef.current;
              if (v) {
                try {
                  v.muted = false;
                  setIsMuted(false);
                  suppressUntilRef.current = Date.now() + 800;
                  await v.play();
                } catch {
                  v.muted = true;
                  setIsMuted(true);
                  await v.play().catch(() => {});
                }
              }
            }}
            className="cinema-btn-primary mt-3 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white sm:mt-4 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            <Play className="h-3.5 w-3.5 fill-current sm:h-4 sm:w-4" />
            Tap to Sync & Play
          </button>
        </div>
      )}

      {/* Non-blocking pill when mobile browser forced muted autoplay */}
      {autoMutedForSync && isMuted && !autoplayBlocked && !mediaError && (
        <button
          type="button"
          onClick={unlockAudioAndSync}
          className="absolute right-3 top-12 z-30 inline-flex items-center gap-1.5 rounded-full border border-red-400/40 bg-cinema-red/95 px-3.5 py-2 text-xs font-semibold text-white shadow-red-glow backdrop-blur-md transition hover:scale-105 active:scale-95 sm:right-4 sm:top-4"
        >
          <VolumeX className="h-4 w-4" />
          Tap for Sound
        </button>
      )}

      {/* 1-Tap Sound Unlock Pill for Mobile Browsers (before first interaction) */}
      {!audioUnlocked && !autoMutedForSync && !autoplayBlocked && !mediaError && !isPlaying && (
        <button
          type="button"
          onClick={unlockAudioAndSync}
          className="absolute right-2.5 top-2.5 z-30 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/80 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md transition hover:border-cinema-red/60 hover:bg-cinema-red/90 active:scale-95 sm:right-4 sm:top-12 sm:px-3.5 sm:py-2"
        >
          <Volume2 className="h-3.5 w-3.5 text-cinema-red" />
          <span className="sm:hidden">Sound Sync</span>
          <span className="hidden sm:inline">Start with Sound Sync</span>
        </button>
      )}

      {/* Playback Error Overlay */}
      {mediaError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center overflow-y-auto bg-[#0f080a]/95 px-4 py-3 text-center sm:px-6 sm:py-6">
          <div className="mb-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400 sm:mb-3 sm:h-12 sm:w-12 sm:rounded-2xl">
            <AlertTriangle className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <h3 className="font-display text-sm font-bold text-white sm:text-lg">
            Media Playback Error
          </h3>
          <p className="mt-1 max-w-md text-[11px] leading-snug text-zinc-300 sm:mt-2 sm:text-sm sm:leading-relaxed">
            {mediaError}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2 sm:mt-5 sm:gap-2.5">
            <a
              href={media.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/10 sm:px-3.5 sm:py-2 sm:text-xs"
            >
              Open Link <ExternalLink className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </a>
            <button
              type="button"
              onClick={onOpenMediaModal}
              className="cinema-btn-primary rounded-xl px-3.5 py-1.5 text-[11px] font-semibold text-white sm:px-4 sm:py-2 sm:text-xs"
            >
              Load Another URL
            </button>
          </div>
        </div>
      )}

      {/* Top Gradient Title Bar */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/35 to-transparent px-4 py-3 transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="truncate pr-4 text-xs font-semibold text-white/95 sm:text-sm">
          {media.title}
        </div>
        <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
          HTML5 Sync
        </span>
      </div>

      {/* Bottom Controls Bar */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/80 to-transparent px-2 pb-2.5 pt-8 transition-opacity duration-300 sm:px-4 sm:pb-3 sm:pt-10 ${
          showControls ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Scrubbing Progress Bar */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Seek timeline"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={Math.floor(currentTime)}
          onClick={handleProgressSeek}
          onTouchEnd={handleProgressSeek}
          className="group/bar relative mb-1.5 flex h-7 cursor-pointer items-center touch-none sm:mb-2.5 sm:h-5"
        >
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/bar:h-2">
            <div
              className="absolute inset-y-0 left-0 bg-white/35"
              style={{ width: `${bufferedPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#FF2A35] to-[#E50914]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div
            className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-cinema-red shadow-[0_0_0_4px_rgba(229,9,20,0.3)] transition-transform group-hover/bar:scale-110"
            style={{ left: `${progressPct}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-1 sm:gap-2">
          {/* Left Controls */}
          <div className="flex min-w-0 items-center gap-0.5 sm:gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-white/20 active:scale-95 sm:bg-transparent"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current sm:h-5 sm:w-5" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current sm:h-5 sm:w-5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="Rewind 10 seconds"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-100 transition hover:bg-white/15 active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="Forward 10 seconds"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-100 transition hover:bg-white/15 active:scale-95"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            {/* Volume */}
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-100 transition hover:bg-white/15 active:scale-95"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-red-400" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Volume"
                className="cinema-slider hidden w-16 sm:block md:w-20"
              />
            </div>

            <div className="ml-0.5 truncate font-mono text-[10px] tabular-nums text-zinc-100 sm:ml-1 sm:text-xs">
              <span>{formatTime(currentTime)}</span>
              <span className="mx-0.5 text-zinc-400 sm:mx-1">/</span>
              <span className="text-zinc-300">{formatTime(duration)}</span>
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {/* Speed Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowRateMenu((prev) => !prev)}
                className="rounded-lg bg-white/10 px-1.5 py-1 font-mono text-[11px] font-semibold text-white transition hover:bg-white/20 sm:bg-transparent sm:px-2 sm:text-xs"
                aria-label="Playback speed"
              >
                {playbackRate}x
              </button>
              {showRateMenu && (
                <div className="absolute bottom-10 right-0 z-30 flex flex-col overflow-hidden rounded-xl border border-white/15 bg-[#121218]/95 p-1 shadow-2xl backdrop-blur-xl">
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleRateChange(rate)}
                      className={`rounded-lg px-3 py-1.5 text-left font-mono text-xs transition ${
                        Math.abs(playbackRate - rate) < 0.01
                          ? 'bg-cinema-red text-white'
                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              )}
            </div>

            {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
              <button
                type="button"
                onClick={togglePip}
                aria-label="Picture in Picture"
                className="hidden h-8 w-8 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/10 hover:text-white sm:flex"
              >
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-white/20 active:scale-95 sm:h-8 sm:w-8 sm:bg-transparent"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" />
              ) : (
                <Maximize className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Floating Chat rendered inside fullscreen element so it stays on top of fullscreen video */}
      {isFullscreen && renderFullscreenOverlay?.()}
    </div>
  );
}
