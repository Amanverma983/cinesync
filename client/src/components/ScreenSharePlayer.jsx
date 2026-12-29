import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Maximize,
  Minimize,
  MonitorUp,
  MonitorX,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';

function buildIceServers() {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];

  const turnUrl = import.meta.env.VITE_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: import.meta.env.VITE_TURN_USERNAME || undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}

export default function ScreenSharePlayer({
  socket,
  isPresenter,
  localStream,
  presenterName,
  partnerConnected,
  onStopSharing,
  reactions = [],
}) {
  const wrapperRef = useRef(null);
  const videoRef = useRef(null);
  const pcRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const remoteStreamRef = useRef(null);

  const [connState, setConnState] = useState(isPresenter ? 'waiting' : 'connecting');
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [isMuted, setIsMuted] = useState(isPresenter);
  const [volume, setVolume] = useState(1);
  const [autoMutedForSync, setAutoMutedForSync] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);

  const cleanupPeerConnection = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore teardown issues
      }
      pcRef.current = null;
    }
    pendingCandidatesRef.current = [];
  }, []);

  const flushCandidates = useCallback(async (pc) => {
    if (!pc.remoteDescription) return;
    const queue = pendingCandidatesRef.current.splice(0);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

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
        video.webkitEnterFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  // Presenter side: bind local preview & send SDP offer when viewer is ready
  useEffect(() => {
    if (!isPresenter || !localStream || !socket) return;

    const audioTracks = localStream.getAudioTracks();
    setHasAudioTrack(audioTracks.length > 0);

    if (videoRef.current) {
      videoRef.current.srcObject = localStream;
      videoRef.current.muted = true; // Never play host's own audio back to avoid echo loop
      videoRef.current.play().catch(() => {});
    }

    const createAndSendOffer = async () => {
      cleanupPeerConnection();
      setConnState('connecting');

      const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
      pcRef.current = pc;

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc:ice-candidate', { candidate: event.candidate });
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') setConnState('connected');
        else if (st === 'connecting') setConnState('connecting');
        else if (st === 'failed') setConnState('failed');
        else if (st === 'disconnected') setConnState('reconnecting');
      };

      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: false,
          offerToReceiveVideo: false,
        });
        await pc.setLocalDescription(offer);
        socket.emit('webrtc:offer', { sdp: pc.localDescription });
      } catch {
        setConnState('failed');
      }
    };

    const onViewerReady = () => {
      createAndSendOffer();
    };

    const onAnswer = async ({ sdp }) => {
      const pc = pcRef.current;
      if (!pc || !sdp) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushCandidates(pc);
      } catch {
        setConnState('failed');
      }
    };

    const onIceCandidate = async ({ candidate }) => {
      const pc = pcRef.current;
      if (!pc || !candidate) return;
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidate
        }
      } else {
        pendingCandidatesRef.current.push(candidate);
      }
    };

    socket.on('screen:viewer-ready', onViewerReady);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIceCandidate);

    if (partnerConnected) {
      createAndSendOffer();
    } else {
      setConnState('waiting');
    }

    return () => {
      socket.off('screen:viewer-ready', onViewerReady);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIceCandidate);
      cleanupPeerConnection();
    };
  }, [isPresenter, localStream, socket, partnerConnected, cleanupPeerConnection, flushCandidates]);

  // Viewer side: listen for offer, attach remote stream with muted-autoplay fallback
  useEffect(() => {
    if (isPresenter || !socket) return;

    const tryPlayRemote = async () => {
      const video = videoRef.current;
      if (!video) return;
      try {
        video.muted = false;
        setIsMuted(false);
        await video.play();
        setNeedsTapToPlay(false);
        setAutoMutedForSync(false);
      } catch {
        // Mobile browser blocked unmuted autoplay — start muted live right away!
        try {
          video.muted = true;
          setIsMuted(true);
          await video.play();
          setNeedsTapToPlay(false);
          setAutoMutedForSync(true);
        } catch {
          setNeedsTapToPlay(true);
        }
      }
    };

    const onOffer = async ({ sdp }) => {
      if (!sdp) return;
      cleanupPeerConnection();
      setConnState('connecting');

      const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
      pcRef.current = pc;
      remoteStreamRef.current = new MediaStream();

      pc.ontrack = (event) => {
        const stream = event.streams?.[0] || remoteStreamRef.current;
        if (!event.streams?.[0]) {
          stream.addTrack(event.track);
        }
        remoteStreamRef.current = stream;
        setHasAudioTrack(stream.getAudioTracks().length > 0);

        if (videoRef.current && videoRef.current.srcObject !== stream) {
          videoRef.current.srcObject = stream;
          tryPlayRemote();
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc:ice-candidate', { candidate: event.candidate });
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === 'connected') setConnState('connected');
        else if (st === 'connecting') setConnState('connecting');
        else if (st === 'failed') setConnState('failed');
        else if (st === 'disconnected') setConnState('reconnecting');
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushCandidates(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:answer', { sdp: pc.localDescription });
      } catch {
        setConnState('failed');
      }
    };

    const onIceCandidate = async ({ candidate }) => {
      const pc = pcRef.current;
      if (!pc || !candidate) return;
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidate
        }
      } else {
        pendingCandidatesRef.current.push(candidate);
      }
    };

    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:ice-candidate', onIceCandidate);
    socket.emit('screen:ready');

    return () => {
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:ice-candidate', onIceCandidate);
      cleanupPeerConnection();
    };
  }, [isPresenter, socket, cleanupPeerConnection, flushCandidates]);

  const handleToggleMute = () => {
    const v = videoRef.current;
    if (!v || isPresenter) return;
    if (v.muted || v.volume === 0) {
      v.muted = false;
      if (v.volume === 0) {
        v.volume = 1;
        setVolume(1);
      }
      setIsMuted(false);
      setAutoMutedForSync(false);
    } else {
      v.muted = true;
      setIsMuted(true);
    }
  };

  const handleVolumeChange = (e) => {
    const v = videoRef.current;
    if (!v || isPresenter) return;
    const next = Number(e.target.value);
    v.volume = next;
    v.muted = next === 0;
    setVolume(next);
    setIsMuted(next === 0);
    if (next > 0) setAutoMutedForSync(false);
  };

  const requestReconnect = () => {
    if (!socket) return;
    setConnState('connecting');
    socket.emit('screen:ready');
  };

  return (
    <div className="space-y-2.5">
      <div
        ref={wrapperRef}
        className="relative aspect-video w-full overflow-hidden rounded-2xl border border-cinema-red/35 bg-black shadow-card"
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isPresenter || isMuted}
          className="h-full w-full bg-black object-contain"
        />

        {/* Floating Emoji Reactions */}
        <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex h-40 justify-end overflow-hidden px-6">
          <div className="relative h-full w-24">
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

        {/* Top Live Status Bar */}
        <div className="absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-3.5 py-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cinema-red px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow-red-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              Live Stream
            </span>
            <span className="text-xs font-medium text-white/90">
              {isPresenter ? 'You are sharing your screen' : `${presenterName || 'Host'}'s screen`}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {connState === 'connected' ? (
              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                P2P Connected
              </span>
            ) : connState === 'waiting' ? (
              <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                Waiting for Partner
              </span>
            ) : connState === 'failed' ? (
              <button
                type="button"
                onClick={requestReconnect}
                className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-red-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-red-200 hover:bg-red-500/30"
              >
                <RefreshCw className="h-3 w-3" /> Retry Stream
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2 py-0.5 text-[10px] font-medium text-zinc-200">
                <Loader2 className="h-3 w-3 animate-spin" />
                Connecting…
              </span>
            )}
          </div>
        </div>

        {/* Viewer Loading / Failed Overlay */}
        {!isPresenter && connState === 'connecting' && !remoteStreamRef.current && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-cinema-red" />
            <p className="font-display text-base font-bold text-white">
              Connecting to {presenterName || 'Host'}&apos;s live stream…
            </p>
            <p className="max-w-sm text-xs text-zinc-400">
              Setting up direct peer-to-peer video &amp; audio stream.
            </p>
          </div>
        )}

        {!isPresenter && connState === 'failed' && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/90 px-6 text-center">
            <AlertTriangle className="h-8 w-8 text-amber-400" />
            <p className="font-display text-base font-bold text-white">
              Direct Stream Connection Failed
            </p>
            <p className="max-w-sm text-xs text-zinc-400">
              Some mobile carrier networks block direct peer-to-peer video. Tap retry, or switch to
              URL Sync Mode for reliable playback on any network.
            </p>
            <button
              type="button"
              onClick={requestReconnect}
              className="cinema-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry Connection
            </button>
          </div>
        )}

        {/* Viewer Muted Autoplay Pill */}
        {!isPresenter && autoMutedForSync && isMuted && !needsTapToPlay && (
          <button
            type="button"
            onClick={handleToggleMute}
            className="absolute right-3 top-14 z-30 inline-flex items-center gap-1.5 rounded-full border border-red-400/40 bg-cinema-red/95 px-3.5 py-2 text-xs font-semibold text-white shadow-red-glow backdrop-blur-md transition hover:scale-105 active:scale-95"
          >
            <VolumeX className="h-4 w-4" />
            Tap for Sound
          </button>
        )}

        {/* Viewer Full Block Fallback */}
        {!isPresenter && needsTapToPlay && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/75 px-6 text-center backdrop-blur-sm">
            <MonitorUp className="mb-3 h-9 w-9 text-cinema-red" />
            <p className="font-display text-lg font-bold text-white">Live Stream Ready</p>
            <p className="mt-1 max-w-sm text-xs text-zinc-300">
              Tap once to watch {presenterName || 'Host'}&apos;s screen with sound.
            </p>
            <button
              type="button"
              onClick={async () => {
                const v = videoRef.current;
                if (!v) return;
                try {
                  v.muted = false;
                  setIsMuted(false);
                  await v.play();
                  setNeedsTapToPlay(false);
                  setAutoMutedForSync(false);
                } catch {
                  v.muted = true;
                  setIsMuted(true);
                  await v.play().catch(() => {});
                  setNeedsTapToPlay(false);
                  setAutoMutedForSync(true);
                }
              }}
              className="cinema-btn-primary mt-4 rounded-full px-5 py-2.5 text-sm font-semibold text-white"
            >
              Watch Live with Sound
            </button>
          </div>
        )}

        {/* Bottom Controls */}
        <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-2 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3.5 py-3">
          <div className="flex items-center gap-2">
            {isPresenter ? (
              <button
                type="button"
                onClick={onStopSharing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cinema-red px-3.5 py-2 text-xs font-semibold text-white shadow-red-sm transition hover:brightness-110"
              >
                <MonitorX className="h-4 w-4" />
                Stop Sharing
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-white transition hover:bg-white/10"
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
                  aria-label="Stream volume"
                  className="cinema-slider hidden w-20 sm:block"
                />
                {!hasAudioTrack && connState === 'connected' && (
                  <span className="ml-1 rounded-full border border-amber-400/30 bg-amber-950/70 px-2.5 py-0.5 text-[10px] font-medium text-amber-200">
                    No audio shared by host
                  </span>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/10 hover:text-white"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Helpful audio tip for presenter */}
      {isPresenter && !hasAudioTrack && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>
            <strong>No audio track detected!</strong> To share movie sound with your partner, click{' '}
            <em>Stop Sharing</em>, share a <strong>Chrome/Edge browser tab</strong>, and turn ON{' '}
            <strong>&ldquo;Share tab audio&rdquo;</strong>.
          </span>
        </div>
      )}
    </div>
  );
}
