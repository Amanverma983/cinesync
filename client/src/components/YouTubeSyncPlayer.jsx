import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Loader2, Volume2, VolumeX } from 'lucide-react';

let youtubeApiPromise = null;

function loadYouTubeApi() {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prevCallback = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === 'function') prevCallback();
      resolve(window.YT);
    };

    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        youtubeApiPromise = null;
        reject(new Error('Failed to load YouTube Player API'));
      };
      document.head.appendChild(tag);
    }

    setTimeout(() => {
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
      }
    }, 6000);
  });

  return youtubeApiPromise;
}

export default function YouTubeSyncPlayer({
  media,
  remoteCommand,
  onUserAction,
  onHeartbeat,
  onLoadAnother,
  getExpectedTime,
}) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const suppressUntilRef = useRef(0);
  const lastTimeRef = useRef(0);
  const lastCommandIdRef = useRef(null);
  const latestRemoteCommandRef = useRef(remoteCommand);
  const isReadyRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [embedError, setEmbedError] = useState(null);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [autoMutedForSync, setAutoMutedForSync] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  useEffect(() => {
    latestRemoteCommandRef.current = remoteCommand;
  }, [remoteCommand]);

  const tryAutoplayWithMutedFallback = (player) => {
    suppressUntilRef.current = Date.now() + 1200;
    player.playVideo();

    setTimeout(() => {
      if (!isReadyRef.current || !playerRef.current) return;
      const st = playerRef.current.getPlayerState?.();
      if (st === window.YT?.PlayerState?.PLAYING || st === window.YT?.PlayerState?.BUFFERING) {
        setNeedsTapToPlay(false);
        return;
      }
      // Mobile browsers block unmuted autoplay — retry muted so video still starts playing!
      try {
        suppressUntilRef.current = Date.now() + 1200;
        playerRef.current.mute?.();
        playerRef.current.playVideo?.();
        setAutoMutedForSync(true);
      } catch {
        setNeedsTapToPlay(true);
        return;
      }

      setTimeout(() => {
        if (!isReadyRef.current || !playerRef.current) return;
        const st2 = playerRef.current.getPlayerState?.();
        if (st2 !== window.YT?.PlayerState?.PLAYING && st2 !== window.YT?.PlayerState?.BUFFERING) {
          setNeedsTapToPlay(true);
        } else {
          setNeedsTapToPlay(false);
        }
      }, 650);
    }, 650);
  };

  // Initialize YouTube player
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setEmbedError(null);
    setNeedsTapToPlay(false);
    setAutoMutedForSync(false);
    setAudioUnlocked(false);
    isReadyRef.current = false;

    const mountNode = document.createElement('div');
    if (containerRef.current) {
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(mountNode);
    }

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        const player = new YT.Player(mountNode, {
          host: 'https://www.youtube-nocookie.com',
          videoId: media.videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            fs: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              playerRef.current = player;
              isReadyRef.current = true;
              setReady(true);

              const iframe = player.getIframe?.();
              if (iframe) {
                iframe.className = 'w-full h-full border-0';
                iframe.allow =
                  'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
              }

              // Apply latest room playback on join/mount
              const initial = latestRemoteCommandRef.current?.playback;
              if (initial) {
                const target = getExpectedTime(initial);
                suppressUntilRef.current = Date.now() + 1200;
                if (target > 1) {
                  player.seekTo(target, true);
                }
                if (initial.isPlaying) {
                  tryAutoplayWithMutedFallback(player);
                } else {
                  player.pauseVideo();
                }
              }
            },
            onStateChange: (event) => {
              if (cancelled || !isReadyRef.current) return;
              if (Date.now() < suppressUntilRef.current) return;

              const currentTime = Number(player.getCurrentTime?.() || 0);
              lastTimeRef.current = currentTime;

              if (event.data === window.YT.PlayerState.PLAYING) {
                setNeedsTapToPlay(false);
                setAudioUnlocked(true);
                onUserAction?.({
                  action: 'play',
                  currentTime,
                  isPlaying: true,
                });
              } else if (event.data === window.YT.PlayerState.PAUSED) {
                onUserAction?.({
                  action: 'pause',
                  currentTime,
                  isPlaying: false,
                });
              } else if (event.data === window.YT.PlayerState.ENDED) {
                onUserAction?.({
                  action: 'ended',
                  currentTime,
                  isPlaying: false,
                });
              }
            },
            onError: (event) => {
              const code = event?.data;
              if (code === 101 || code === 150) {
                setEmbedError(
                  'The video owner has disabled embedding on external websites for this YouTube video.'
                );
              } else if (code === 100) {
                setEmbedError('This YouTube video was not found or has been set to private.');
              } else {
                setEmbedError(
                  'YouTube could not play this video inside the embedded player. Try another URL.'
                );
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setEmbedError(
            'Could not load the YouTube player API. Check your connection or try a direct MP4/WebM link.'
          );
        }
      });

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy?.();
      } catch {
        // Ignore teardown issues
      }
      playerRef.current = null;
      isReadyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media.videoId]);

  // Apply remote commands
  useEffect(() => {
    if (!remoteCommand || !isReadyRef.current || !playerRef.current) return;
    if (remoteCommand.id === lastCommandIdRef.current) return;
    lastCommandIdRef.current = remoteCommand.id;

    const player = playerRef.current;
    const { playback, mode } = remoteCommand;
    if (!playback) return;

    const target = getExpectedTime(playback);
    const localTime = Number(player.getCurrentTime?.() || 0);
    const drift = Math.abs(localTime - target);

    if (mode === 'drift') {
      if (drift > 2.2) {
        suppressUntilRef.current = Date.now() + 850;
        player.seekTo(target, true);
      }
      return;
    }

    suppressUntilRef.current = Date.now() + 900;

    if (typeof playback.playbackRate === 'number' && player.setPlaybackRate) {
      player.setPlaybackRate(playback.playbackRate);
    }

    if (drift > 1.2 || mode === 'initial') {
      player.seekTo(target, true);
      lastTimeRef.current = target;
    }

    if (playback.isPlaying) {
      tryAutoplayWithMutedFallback(player);
    } else {
      setNeedsTapToPlay(false);
      player.pauseVideo();
    }
  }, [remoteCommand, getExpectedTime]);

  // Detect manual scrubbing inside the YouTube iframe & send periodic heartbeat
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isReadyRef.current || !playerRef.current) return;
      const player = playerRef.current;
      const state = player.getPlayerState?.();
      const nowTime = Number(player.getCurrentTime?.() || 0);

      if (Date.now() > suppressUntilRef.current) {
        const diff = Math.abs(nowTime - lastTimeRef.current);
        if (diff > 2.8) {
          onUserAction?.({
            action: 'seek',
            currentTime: nowTime,
            isPlaying: state === window.YT?.PlayerState?.PLAYING,
          });
        } else if (state === window.YT?.PlayerState?.PLAYING) {
          onHeartbeat?.({ currentTime: nowTime, isPlaying: true });
        }
      }
      lastTimeRef.current = nowTime;
    }, 1500);

    return () => clearInterval(interval);
  }, [onUserAction, onHeartbeat]);

  if (embedError) {
    return (
      <div className="flex min-h-[240px] aspect-video w-full flex-col items-center justify-center rounded-none border-y border-red-500/25 bg-[#0e080a] px-6 text-center sm:min-h-0 sm:rounded-2xl sm:border">
        <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h3 className="font-display text-lg font-bold text-white">YouTube Embed Restricted</h3>
        <p className="mt-2 max-w-md text-sm text-zinc-400">{embedError}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <a
            href={media.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
          >
            Open on YouTube <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={onLoadAnother}
            className="cinema-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white"
          >
            Load Another URL
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-[240px] aspect-video w-full overflow-hidden rounded-none border-y border-white/[0.08] bg-black shadow-card sm:min-h-0 sm:rounded-2xl sm:border">
      <div ref={containerRef} className="h-full w-full" />

      {!ready && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/90">
          <Loader2 className="h-7 w-7 animate-spin text-cinema-red" />
          <span className="text-xs font-medium text-zinc-400">Loading YouTube player…</span>
        </div>
      )}

      {!audioUnlocked && !autoMutedForSync && !needsTapToPlay && ready && (
        <button
          type="button"
          onClick={() => {
            suppressUntilRef.current = Date.now() + 900;
            playerRef.current?.unMute?.();
            playerRef.current?.setVolume?.(100);
            setAudioUnlocked(true);
            const latest = latestRemoteCommandRef.current?.playback;
            if (latest?.isPlaying) {
              playerRef.current?.playVideo?.();
            } else {
              playerRef.current?.playVideo?.();
              setTimeout(() => {
                if (!latestRemoteCommandRef.current?.playback?.isPlaying) {
                  playerRef.current?.pauseVideo?.();
                }
              }, 150);
            }
          }}
          className="absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-3.5 py-2 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md transition hover:border-cinema-red/60 hover:bg-cinema-red/90 active:scale-95"
        >
          <Volume2 className="h-3.5 w-3.5 text-cinema-red" />
          Start with Sound Sync
        </button>
      )}

      {autoMutedForSync && !needsTapToPlay && (
        <button
          type="button"
          onClick={() => {
            suppressUntilRef.current = Date.now() + 700;
            playerRef.current?.unMute?.();
            playerRef.current?.setVolume?.(100);
            playerRef.current?.playVideo?.();
            setAutoMutedForSync(false);
            setAudioUnlocked(true);
          }}
          className="absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-red-400/40 bg-cinema-red/95 px-3.5 py-2 text-xs font-semibold text-white shadow-red-glow backdrop-blur-md transition hover:scale-105 active:scale-95"
        >
          <VolumeX className="h-4 w-4" />
          Tap for Sound
        </button>
      )}

      {needsTapToPlay && (
        <button
          type="button"
          onClick={() => {
            suppressUntilRef.current = Date.now() + 900;
            playerRef.current?.unMute?.();
            playerRef.current?.setVolume?.(100);
            playerRef.current?.playVideo?.();
            setNeedsTapToPlay(false);
            setAutoMutedForSync(false);
          }}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-cinema-red px-5 py-2 text-xs font-semibold text-white shadow-red-glow transition hover:brightness-110"
        >
          Tap to Sync Playback
        </button>
      )}
    </div>
  );
}
