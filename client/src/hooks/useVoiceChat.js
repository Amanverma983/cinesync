import { useCallback, useEffect, useRef, useState } from 'react';

function buildIceServers() {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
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

export function useVoiceChat({ socket, clientId, notify }) {
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [voiceMembers, setVoiceMembers] = useState([]);
  const [joiningVoice, setJoiningVoice] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const localStreamRef = useRef(null);
  const inVoiceRef = useRef(false);
  const pcsRef = useRef(new Map());
  const pendingIceRef = useRef(new Map());
  const audioElsRef = useRef(new Map());

  const cleanupPeer = useCallback((peerId) => {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // Ignore teardown issues
      }
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    const audioEl = audioElsRef.current.get(peerId);
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.srcObject = null;
        audioEl.remove();
      } catch {
        // Ignore
      }
      audioElsRef.current.delete(peerId);
    }
  }, []);

  const cleanupAll = useCallback(() => {
    for (const peerId of Array.from(pcsRef.current.keys())) {
      cleanupPeer(peerId);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    inVoiceRef.current = false;
    setInVoice(false);
    setIsMuted(false);
    setAudioBlocked(false);
  }, [cleanupPeer]);

  const attachRemoteAudio = useCallback((peerId, stream) => {
    let audio = audioElsRef.current.get(peerId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.playsInline = true;
      audio.dataset.cinesyncVoicePeer = peerId;
      audio.style.display = 'none';
      document.body.appendChild(audio);
      audioElsRef.current.set(peerId, audio);
    }
    audio.srcObject = stream;
    audio
      .play()
      .then(() => setAudioBlocked(false))
      .catch(() => setAudioBlocked(true));
  }, []);

  const createPeerConnection = useCallback(
    (peerId) => {
      if (!socket || !localStreamRef.current) return null;
      cleanupPeer(peerId);

      const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
      pcsRef.current.set(peerId, pc);
      pendingIceRef.current.set(peerId, []);

      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('voice:ice-candidate', {
            candidate: event.candidate,
            targetClientId: peerId,
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams?.[0] || new MediaStream([event.track]);
        attachRemoteAudio(peerId, stream);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          cleanupPeer(peerId);
        }
      };

      return pc;
    },
    [socket, cleanupPeer, attachRemoteAudio]
  );

  const flushIce = useCallback(async (peerId, pc) => {
    const queue = pendingIceRef.current.get(peerId) || [];
    pendingIceRef.current.set(peerId, []);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

  const callPeer = useCallback(
    async (peerId) => {
      if (!inVoiceRef.current || !peerId || peerId === clientId) return;
      const pc = createPeerConnection(peerId);
      if (!pc) return;
      try {
        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);
        socket.emit('voice:offer', {
          sdp: pc.localDescription,
          targetClientId: peerId,
        });
      } catch {
        cleanupPeer(peerId);
      }
    },
    [clientId, createPeerConnection, socket, cleanupPeer]
  );

  // Wire voice signaling listeners
  useEffect(() => {
    if (!socket) return;

    const onMembers = (list) => {
      setVoiceMembers(Array.isArray(list) ? list : []);
    };

    const onPeerJoined = ({ clientId: peerId, name }) => {
      if (!inVoiceRef.current || !peerId || peerId === clientId) return;
      notify?.(`${name || 'Viewer'} joined voice chat`, 'info');
      // Existing participant initiates offer cleanly
      callPeer(peerId);
    };

    const onPeerLeft = ({ clientId: peerId }) => {
      if (peerId) cleanupPeer(peerId);
    };

    const onOffer = async ({ sdp, originClientId }) => {
      if (!inVoiceRef.current || !sdp || !originClientId) return;
      let pc = pcsRef.current.get(originClientId);
      if (!pc) {
        pc = createPeerConnection(originClientId);
      } else if (pc.signalingState !== 'stable') {
        // Deterministic glare tie-breaker
        const polite = clientId < originClientId;
        if (!polite) return;
      }
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushIce(originClientId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('voice:answer', {
          sdp: pc.localDescription,
          targetClientId: originClientId,
        });
      } catch {
        cleanupPeer(originClientId);
      }
    };

    const onAnswer = async ({ sdp, originClientId }) => {
      const pc = pcsRef.current.get(originClientId);
      if (!pc || !sdp) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushIce(originClientId, pc);
      } catch {
        cleanupPeer(originClientId);
      }
    };

    const onIceCandidate = async ({ candidate, originClientId }) => {
      if (!candidate || !originClientId) return;
      const pc = pcsRef.current.get(originClientId);
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidate
        }
      } else {
        const list = pendingIceRef.current.get(originClientId) || [];
        list.push(candidate);
        pendingIceRef.current.set(originClientId, list);
      }
    };

    socket.on('voice:members', onMembers);
    socket.on('voice:peer-joined', onPeerJoined);
    socket.on('voice:peer-left', onPeerLeft);
    socket.on('voice:offer', onOffer);
    socket.on('voice:answer', onAnswer);
    socket.on('voice:ice-candidate', onIceCandidate);

    return () => {
      socket.off('voice:members', onMembers);
      socket.off('voice:peer-joined', onPeerJoined);
      socket.off('voice:peer-left', onPeerLeft);
      socket.off('voice:offer', onOffer);
      socket.off('voice:answer', onAnswer);
      socket.off('voice:ice-candidate', onIceCandidate);
    };
  }, [socket, clientId, callPeer, cleanupPeer, createPeerConnection, flushIce, notify]);

  // Cleanup on unmount
  useEffect(() => () => cleanupAll(), [cleanupAll]);

  const joinVoice = useCallback(async () => {
    if (!socket?.connected || inVoiceRef.current || joiningVoice) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      notify?.('Microphone is not supported on this browser.', 'error');
      return;
    }

    setJoiningVoice(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      localStreamRef.current = stream;
      inVoiceRef.current = true;
      setInVoice(true);
      setIsMuted(false);

      socket.emit('voice:join', (res) => {
        if (!res?.ok) {
          cleanupAll();
          notify?.(res?.error || 'Could not join voice chat.', 'error');
          return;
        }
        setVoiceMembers(res.members || []);
        notify?.('Voice chat connected — talk live!', 'success');
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError') {
        notify?.('Microphone permission denied. Allow mic access in browser settings.', 'error');
      } else {
        notify?.('Could not access microphone.', 'error');
      }
    } finally {
      setJoiningVoice(false);
    }
  }, [socket, joiningVoice, cleanupAll, notify]);

  const leaveVoice = useCallback(() => {
    if (!inVoiceRef.current) return;
    socket?.emit('voice:leave');
    cleanupAll();
    notify?.('Left voice chat', 'info');
  }, [socket, cleanupAll, notify]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const unlockVoiceAudio = useCallback(() => {
    for (const audio of audioElsRef.current.values()) {
      audio.play().catch(() => {});
    }
    setAudioBlocked(false);
  }, []);

  return {
    inVoice,
    isMuted,
    voiceMembers,
    setVoiceMembers,
    joiningVoice,
    audioBlocked,
    joinVoice,
    leaveVoice,
    toggleMute,
    unlockVoiceAudio,
    forceCleanupVoice: cleanupAll,
  };
}
