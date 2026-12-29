import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  Copy,
  Crown,
  Link2,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MonitorX,
  PhoneOff,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Tv,
  Unlock,
  UserCheck,
  UserMinus,
  UserX,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo.jsx';
import CreatorBadge from '../components/CreatorBadge.jsx';
import UniversalPlayer from '../components/UniversalPlayer.jsx';
import ScreenSharePlayer from '../components/ScreenSharePlayer.jsx';
import MediaModal from '../components/MediaModal.jsx';
import MiniChatPortal, { openFloatingMiniChat, PopoutChatIcon } from '../components/MiniChatPortal.jsx';
import FloatingChatWidget from '../components/FloatingChatWidget.jsx';
import { useVoiceChat } from '../hooks/useVoiceChat.js';
import {
  REACTION_EMOJIS,
  apiRequest,
  buildInviteUrl,
  copyToClipboard,
  formatTime,
} from '../lib/config.js';
import { createSyncSocket } from '../lib/socket.js';

export default function RoomPage({ code, displayName, clientId, onLeaveRoom, notify }) {
  const socketRef = useRef(null);
  const [socketInstance, setSocketInstance] = useState(null);
  const clockOffsetRef = useRef(0);
  const versionRef = useRef(0);
  const chatListRef = useRef(null);
  const chatNearBottomRef = useRef(true);
  const [showJumpLatest, setShowJumpLatest] = useState(false);

  const [pipWindow, setPipWindow] = useState(null);
  const pipWindowRef = useRef(null);
  useEffect(() => {
    pipWindowRef.current = pipWindow;
  }, [pipWindow]);

  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const floatingChatOpenRef = useRef(false);
  const [unreadFloating, setUnreadFloating] = useState(0);
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  useEffect(() => {
    floatingChatOpenRef.current = floatingChatOpen;
    if (floatingChatOpen) setUnreadFloating(0);
  }, [floatingChatOpen]);

  const voice = useVoiceChat({ socket: socketInstance, clientId, notify });

  const [joining, setJoining] = useState(true);
  const [waitingApproval, setWaitingApproval] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [rttMs, setRttMs] = useState(null);

  const [participants, setParticipants] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [roomSettings, setRoomSettings] = useState({
    maxUsers: 2,
    locked: false,
    approvalRequired: false,
  });
  const [media, setMedia] = useState(null);
  const [remoteCommand, setRemoteCommand] = useState(null);
  const [screenShare, setScreenShare] = useState({
    active: false,
    hostClientId: null,
    hostName: null,
    startedAt: null,
  });
  const [localScreenStream, setLocalScreenStream] = useState(null);
  const localScreenStreamRef = useRef(null);
  const [messages, setMessages] = useState([]);
  const [activity, setActivity] = useState([]);
  const [reactions, setReactions] = useState([]);

  const [quickUrl, setQuickUrl] = useState('');
  const [quickLoading, setQuickLoading] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);

  const [sideTab, setSideTab] = useState('chat');
  const sideTabRef = useRef('chat');
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');

  useEffect(() => {
    sideTabRef.current = sideTab;
  }, [sideTab]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [lastSyncNote, setLastSyncNote] = useState('');

  const inviteUrl = useMemo(() => buildInviteUrl(code), [code]);
  const selfParticipant = useMemo(
    () => participants.find((p) => p.isSelf) || null,
    [participants]
  );
  const isHost = selfParticipant?.role === 'host';
  const otherParticipants = useMemo(
    () => participants.filter((p) => !p.isSelf),
    [participants]
  );
  const connectedOthersCount = useMemo(
    () => otherParticipants.filter((p) => p.connected).length,
    [otherParticipants]
  );
  const partner = otherParticipants[0] || null;

  // Convert server playback snapshot into local expected timestamp using measured clock offset
  const getExpectedTime = useCallback((playback) => {
    if (!playback) return 0;
    const base = Number(playback.currentTime) || 0;
    if (!playback.isPlaying) return base;
    const serverNow = Date.now() + clockOffsetRef.current;
    const elapsed = Math.max(0, (serverNow - (playback.serverTime || serverNow)) / 1000);
    return base + elapsed * (playback.playbackRate || 1);
  }, []);

  const flashSyncNote = useCallback((text) => {
    setLastSyncNote(text);
    setTimeout(() => {
      setLastSyncNote((curr) => (curr === text ? '' : curr));
    }, 2600);
  }, []);

  // Connect Socket.IO and wire all real-time room & sync events
  useEffect(() => {
    const socket = createSyncSocket();
    socketRef.current = socket;
    setSocketInstance(socket);

    const applyRoomSnapshot = (room, socket) => {
      setParticipants(room.participants || []);
      voice.setVoiceMembers(room.voiceMembers || []);
      setPendingRequests(room.pendingRequests || []);
      setRoomSettings({
        maxUsers: room.maxUsers || 2,
        locked: Boolean(room.locked),
        approvalRequired: Boolean(room.approvalRequired),
      });
      setMedia(room.media || null);
      setScreenShare(
        room.screenShare || {
          active: false,
          hostClientId: null,
          hostName: null,
          startedAt: null,
        }
      );
      setMessages(room.messages || []);
      setActivity(room.activity || []);
      if (room.playback) {
        versionRef.current = room.playback.version || 0;
        setRemoteCommand({
          id: `init-${Date.now()}-${room.playback.version}`,
          mode: 'initial',
          playback: room.playback,
        });
      }
      setWaitingApproval(false);
      setJoining(false);
      setJoinError('');
      setReconnecting(false);

      // Measure initial clock offset with server
      const sentAt = Date.now();
      socket.emit('sync:ping', sentAt, (pingRes) => {
        if (pingRes?.serverTime) {
          const rtt = Date.now() - sentAt;
          setRttMs(rtt);
          clockOffsetRef.current = pingRes.serverTime - (sentAt + rtt / 2);
        }
      });
    };

    const joinPrivateRoom = () => {
      socket.emit('room:join', { code, name: displayName, clientId }, (res) => {
        if (!res?.ok) {
          setJoining(false);
          setWaitingApproval(false);
          setJoinError(res?.message || 'Unable to join this private room.');
          return;
        }

        if (res.status === 'pending') {
          setRoomSettings((prev) => ({ ...prev, maxUsers: res.maxUsers || prev.maxUsers }));
          setJoining(false);
          setWaitingApproval(true);
          setJoinError('');
          return;
        }

        applyRoomSnapshot(res.room, socket);
      });
    };

    socket.on('connect', () => {
      setConnected(true);
      setReconnecting(false);
      joinPrivateRoom();
    });

    socket.on('disconnect', () => {
      setConnected(false);
      setReconnecting(true);
    });

    socket.on('room:participants', (list) => {
      setParticipants(Array.isArray(list) ? list : []);
    });

    socket.on('room:settings', (next) => {
      if (!next) return;
      setRoomSettings((prev) => ({
        maxUsers: next.maxUsers ?? prev.maxUsers,
        locked: typeof next.locked === 'boolean' ? next.locked : prev.locked,
        approvalRequired:
          typeof next.approvalRequired === 'boolean'
            ? next.approvalRequired
            : prev.approvalRequired,
      }));
    });

    socket.on('room:pending', (list) => {
      const arr = Array.isArray(list) ? list : [];
      setPendingRequests((prev) => {
        if (arr.length > prev.length) {
          const newest = arr[arr.length - 1];
          if (newest?.name) notify?.(`${newest.name} wants to join the room`, 'info');
        }
        return arr;
      });
    });

    socket.on('room:approved', (payload) => {
      if (payload?.room) {
        notify?.('Host approved your request!', 'success');
        applyRoomSnapshot(payload.room, socket);
      }
    });

    socket.on('room:rejected', (payload) => {
      setWaitingApproval(false);
      setJoinError(payload?.message || 'The host declined your request to join.');
    });

    socket.on('room:kicked', (payload) => {
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
        localScreenStreamRef.current = null;
        setLocalScreenStream(null);
      }
      setWaitingApproval(false);
      setJoinError(payload?.message || 'You were removed from this room by the host.');
    });

    socket.on('room:activity', (entry) => {
      if (!entry) return;
      setActivity((prev) => [...prev.slice(-29), entry]);
    });

    socket.on('media:updated', (payload) => {
      setMedia(payload.media || null);
      if (payload.playback) {
        versionRef.current = payload.playback.version || 0;
        setRemoteCommand({
          id: `media-${Date.now()}-${payload.playback.version}`,
          mode: 'initial',
          playback: payload.playback,
        });
      }
      if (payload.originClientId !== clientId) {
        const msg = payload.media
          ? `${payload.originName || 'Partner'} loaded "${payload.media.title}"`
          : `${payload.originName || 'Partner'} cleared the player`;
        notify?.(msg, 'info');
      }
    });

    socket.on('sync:update', (payload) => {
      if (!payload?.playback) return;
      if (payload.originClientId === clientId) return;

      // Reject out-of-order stale sync updates
      const incomingVersion = payload.playback.version ?? 0;
      if (incomingVersion < versionRef.current) return;
      versionRef.current = incomingVersion;

      setRemoteCommand({
        id: `sync-${Date.now()}-${incomingVersion}-${payload.action}`,
        mode: 'sync',
        action: payload.action,
        playback: payload.playback,
      });

      const who = payload.originName || 'Partner';
      const timeLabel = formatTime(payload.playback.currentTime);
      if (payload.action === 'play') flashSyncNote(`${who} pressed play (${timeLabel})`);
      else if (payload.action === 'pause') flashSyncNote(`${who} paused (${timeLabel})`);
      else if (payload.action === 'seek') flashSyncNote(`${who} jumped to ${timeLabel}`);
      else if (payload.action === 'rate')
        flashSyncNote(`${who} set speed to ${payload.playback.playbackRate}x`);
    });

    socket.on('sync:drift', (payload) => {
      if (!payload?.playback || payload.originClientId === clientId) return;
      if ((payload.playback.version ?? 0) < versionRef.current) return;
      setRemoteCommand({
        id: `drift-${Date.now()}`,
        mode: 'drift',
        playback: payload.playback,
      });
    });

    socket.on('chat:message', (msg) => {
      if (!msg) return;
      setMessages((prev) => [...prev.slice(-99), msg]);
      if (msg.clientId !== clientId) {
        if (sideTabRef.current !== 'chat') {
          setUnreadChat((c) => c + 1);
        }
        if (!floatingChatOpenRef.current) {
          setUnreadFloating((c) => c + 1);
        }
      }
    });

    socket.on('reaction:burst', (burst) => {
      if (!burst) return;
      setReactions((prev) => [...prev.slice(-12), burst]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== burst.id));
      }, 2100);
    });

    socket.on('screen:started', (state) => {
      if (!state) return;
      setScreenShare(state);
      if (state.hostClientId !== clientId) {
        notify?.(`${state.hostName || 'Partner'} started live screen share`, 'info');
      }
    });

    socket.on('screen:stopped', (state) => {
      setScreenShare(
        state || { active: false, hostClientId: null, hostName: null, startedAt: null }
      );
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
        localScreenStreamRef.current = null;
        setLocalScreenStream(null);
      }
    });

    // Periodic RTT + clock drift calibration
    const pingInterval = setInterval(() => {
      if (!socket.connected) return;
      const sentAt = Date.now();
      socket.emit('sync:ping', sentAt, (res) => {
        if (res?.serverTime) {
          const rtt = Date.now() - sentAt;
          setRttMs(rtt);
          clockOffsetRef.current = res.serverTime - (sentAt + rtt / 2);
        }
      });
    }, 15000);

    // Re-sync cleanly when returning from background tab / mobile screen lock
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && socket.connected) {
        socket.emit('sync:request', (res) => {
          if (res?.ok && res.playback) {
            versionRef.current = res.playback.version || versionRef.current;
            setRemoteCommand({
              id: `wake-${Date.now()}`,
              mode: 'drift',
              playback: res.playback,
            });
          }
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(pingInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
        localScreenStreamRef.current = null;
      }
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      socket.disconnect();
      socketRef.current = null;
      setSocketInstance(null);
    };
  }, [code, displayName, clientId, flashSyncNote, notify]);

  const scrollSidebarChatToBottom = useCallback((force = false) => {
    const el = chatListRef.current;
    if (!el) return;
    if (force || chatNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      requestAnimationFrame(() => {
        if (chatListRef.current) {
          chatListRef.current.scrollTop = chatListRef.current.scrollHeight;
        }
      });
      chatNearBottomRef.current = true;
      setShowJumpLatest(false);
    } else {
      setShowJumpLatest(true);
    }
  }, []);

  // Snap to latest message cleanly whenever chat opens or a new message arrives (without scrolling the page)
  useEffect(() => {
    if (sideTab !== 'chat') return;
    const latest = messages[messages.length - 1];
    const isMine = latest?.clientId === clientId;
    scrollSidebarChatToBottom(isMine);
  }, [messages, sideTab, clientId, scrollSidebarChatToBottom]);

  useEffect(() => {
    if (sideTab === 'chat') {
      chatNearBottomRef.current = true;
      scrollSidebarChatToBottom(true);
    }
  }, [sideTab, scrollSidebarChatToBottom]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e) => {
      if (e.matches) {
        setSideTab((prev) => (prev === 'viewers' ? 'chat' : prev));
      }
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Emit local player actions to server
  const handleUserAction = useCallback((actionPayload) => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit(
      'sync:action',
      {
        ...actionPayload,
        eventId: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      },
      (ack) => {
        if (ack?.ok && ack.playback?.version) {
          versionRef.current = Math.max(versionRef.current, ack.playback.version);
        }
      }
    );
  }, []);

  const handleHeartbeat = useCallback((hb) => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit('sync:heartbeat', {
      ...hb,
      version: versionRef.current,
    });
  }, []);

  const handleRequestSync = useCallback(() => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit('sync:request', (res) => {
      if (res?.ok && res.playback) {
        versionRef.current = res.playback.version || versionRef.current;
        setRemoteCommand({
          id: `manual-${Date.now()}`,
          mode: 'initial',
          playback: res.playback,
        });
        flashSyncNote('Synced with room');
      }
    });
  }, [flashSyncNote]);

  const handleSelectMedia = useCallback(
    (mediaObj) => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        notify?.('Not connected to the room yet.', 'error');
        return;
      }
      socket.emit('media:set', { media: mediaObj }, (res) => {
        if (res?.ok) {
          notify?.(`Loaded "${mediaObj.title}"`, 'success');
        } else {
          notify?.(res?.error || 'Could not update room media.', 'error');
        }
      });
    },
    [notify]
  );

  const handleClearMedia = () => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit('media:set', { media: null });
  };

  const handleQuickLoad = async (e) => {
    e.preventDefault();
    const trimmed = quickUrl.trim();
    if (!trimmed) {
      setMediaModalOpen(true);
      return;
    }
    setQuickLoading(true);
    try {
      const { ok, data } = await apiRequest('/api/media/inspect', {
        method: 'POST',
        body: JSON.stringify({ url: trimmed }),
      });
      if (!ok || !data?.ok) {
        notify?.(data?.error || 'Could not inspect that URL.', 'error');
        return;
      }
      handleSelectMedia(data);
      setQuickUrl('');
    } catch {
      notify?.('Unable to reach server to inspect that URL.', 'error');
    } finally {
      setQuickLoading(false);
    }
  };

  const handleCopyCode = async () => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopiedCode(true);
      notify?.(`Room code ${code} copied`, 'success');
      setTimeout(() => setCopiedCode(false), 1800);
    } else {
      notify?.('Could not copy room code automatically.', 'error');
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(inviteUrl);
    if (ok) {
      setCopiedLink(true);
      notify?.('Private invite link copied!', 'success');
      setTimeout(() => setCopiedLink(false), 1800);
    } else {
      notify?.('Could not copy invite link automatically.', 'error');
    }
  };

  const sendChatText = useCallback(
    (rawText) => {
      const text = String(rawText || '').trim();
      if (!text) return;
      const socket = socketRef.current;
      if (!socket?.connected) {
        notify?.('Reconnecting… message not sent.', 'error');
        return;
      }
      socket.emit('chat:send', { text });
    },
    [notify]
  );

  const handleSendChat = (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatInput('');
    sendChatText(text);
  };

  const handleToggleMiniChat = async () => {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      setPipWindow(null);
      return;
    }
    const win = await openFloatingMiniChat({
      title: `CineSync #${code}`,
      onClose: () => setPipWindow(null),
    });
    if (!win) {
      notify?.('Pop-out blocked by browser. Allow pop-ups for floating chat.', 'error');
      return;
    }
    setPipWindow(win);
    notify?.('Floating Mini Chat opened — watch fullscreen without switching tabs!', 'success');
  };

  const handleReaction = (emoji) => {
    socketRef.current?.emit('reaction:send', { emoji });
  };

  const stopScreenShare = useCallback(() => {
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
    }
    setLocalScreenStream(null);
    setScreenShare({ active: false, hostClientId: null, hostName: null, startedAt: null });
    socketRef.current?.emit('screen:stop');
  }, []);

  const startScreenShare = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      notify?.('Wait until connected to start sharing.', 'error');
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      notify?.(
        'Screen share with audio is supported on Desktop Chrome/Edge. On phones, use URL Sync Mode.',
        'error'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 30, max: 30 },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 2,
          sampleRate: 48000,
        },
      });

      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopScreenShare();
        };
      }

      localScreenStreamRef.current = stream;
      setLocalScreenStream(stream);

      socket.emit('screen:start', (res) => {
        if (res?.ok && res.screenShare) {
          setScreenShare(res.screenShare);
          const hasAudio = stream.getAudioTracks().length > 0;
          notify?.(
            hasAudio
              ? 'Live screen + audio sharing started!'
              : 'Screen shared without audio — check "Share tab audio" for movie sound.',
            hasAudio ? 'success' : 'info'
          );
        } else {
          stopScreenShare();
          notify?.(res?.error || 'Could not start screen share.', 'error');
        }
      });
    } catch (err) {
      if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
        notify?.('Could not capture your screen. Please try Chrome or Edge on desktop.', 'error');
      }
    }
  }, [notify, stopScreenShare]);

  // Host moderation handlers
  const handleApproveRequest = (targetClientId) => {
    socketRef.current?.emit('host:approve', { clientId: targetClientId }, (res) => {
      if (!res?.ok && res?.error) notify?.(res.error, 'error');
    });
  };

  const handleRejectRequest = (targetClientId) => {
    socketRef.current?.emit('host:reject', { clientId: targetClientId }, (res) => {
      if (res?.ok) notify?.('Join request declined', 'info');
    });
  };

  const handleKickViewer = (targetClientId, name) => {
    socketRef.current?.emit('host:kick', { clientId: targetClientId }, (res) => {
      if (res?.ok) notify?.(`Removed ${name} from the room`, 'info');
      else if (res?.error) notify?.(res.error, 'error');
    });
  };

  const handleToggleLock = () => {
    socketRef.current?.emit('host:toggle-lock', { locked: !roomSettings.locked }, (res) => {
      if (res?.ok) {
        notify?.(res.locked ? 'Room locked — no new viewers can join' : 'Room unlocked', 'info');
      } else if (res?.error) {
        notify?.(res.error, 'error');
      }
    });
  };

  const handleToggleApproval = () => {
    socketRef.current?.emit(
      'host:toggle-approval',
      { approvalRequired: !roomSettings.approvalRequired },
      (res) => {
        if (res?.ok) {
          notify?.(
            res.approvalRequired ? 'Host approval lobby ON' : 'Host approval lobby OFF',
            'info'
          );
        } else if (res?.error) {
          notify?.(res.error, 'error');
        }
      }
    );
  };

  const handleLeave = () => {
    voice.forceCleanupVoice();
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      setPipWindow(null);
    }
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
      setLocalScreenStream(null);
    }
    const socket = socketRef.current;
    if (socket?.connected) {
      socket.emit('room:leave', () => {
        socket.disconnect();
        onLeaveRoom();
      });
      // Safety fallback in case server ack is slow
      setTimeout(() => onLeaveRoom(), 350);
    } else {
      onLeaveRoom();
    }
  };

  // Error screen (e.g., 3rd person rejected or expired room)
  if (joinError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center hero-vignette px-5 text-center">
        <div className="glass-panel w-full max-w-md rounded-2xl p-7 shadow-card">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400 ring-1 ring-red-500/30">
            <Users className="h-7 w-7" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">Cannot Enter Room</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">{joinError}</p>
          <button
            type="button"
            onClick={() => onLeaveRoom(joinError)}
            className="cinema-btn-primary mt-6 w-full rounded-xl py-3 text-sm font-semibold text-white"
          >
            Back to CineSync Home
          </button>
        </div>
        <div className="mt-7">
          <CreatorBadge variant="pill" />
        </div>
      </div>
    );
  }

  // Waiting lobby screen (when host approval is enabled)
  if (waitingApproval) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center hero-vignette px-5 text-center">
        <div className="glass-panel w-full max-w-md rounded-2xl p-7 shadow-card">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-cinema-red/15 text-cinema-red ring-1 ring-cinema-red/30">
            <ShieldCheck className="h-7 w-7 animate-pulse" />
          </div>
          <h1 className="font-display text-2xl font-bold text-white">Waiting for Host Approval</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
            You requested to join room <span className="font-mono font-bold text-white">{code}</span>{' '}
            as <span className="font-semibold text-zinc-200">{displayName}</span>. You&apos;ll enter
            automatically once the host accepts.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-cinema-red" />
            Waiting in private lobby…
          </div>
          <button
            type="button"
            onClick={handleLeave}
            className="mt-6 w-full rounded-xl border border-white/15 bg-white/5 py-3 text-sm font-semibold text-zinc-200 transition hover:bg-white/10"
          >
            Cancel Request
          </button>
        </div>
        <div className="mt-7">
          <CreatorBadge variant="pill" />
        </div>
      </div>
    );
  }

  // Initial room join loader
  if (joining) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center hero-vignette px-5 text-center">
        <Loader2 className="h-9 w-9 animate-spin text-cinema-red" />
        <p className="mt-4 font-display text-lg font-semibold text-white">
          Entering Private Room <span className="font-mono text-cinema-red">{code}</span>
        </p>
        <p className="mt-1 text-xs text-zinc-400">Establishing real-time WebSocket sync…</p>
        <div className="mt-8">
          <CreatorBadge variant="pill" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cinema-black text-white safe-bottom">
      {/* Subtle Ambient Red Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_60%_100%_at_50%_0%,rgba(229,9,20,0.14),transparent_70%)]"
      />

      {/* Top Room Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-cinema-black/90 backdrop-blur-xl safe-top">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <BrandLogo size="sm" compactMobile onClick={handleLeave} />

            {/* Room Code Pill + Copy */}
            <button
              type="button"
              onClick={handleCopyCode}
              title="Tap to copy 6-digit room code"
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-cinema-surface px-2.5 py-1.5 transition hover:border-white/25 active:scale-95"
            >
              <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-zinc-500 sm:inline">
                Room
              </span>
              <span className="font-mono text-xs font-bold tracking-[0.14em] text-white sm:text-sm sm:tracking-[0.16em]">
                {code}
              </span>
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Live Partner Connection Badge */}
            <div
              className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium md:inline-flex ${partner?.connected
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : partner?.reconnecting
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300'
                }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${partner?.connected
                    ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                    : partner?.reconnecting
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-zinc-500'
                  }`}
              />
              {connectedOthersCount > 1
                ? `${connectedOthersCount} others connected (${participants.length}/${roomSettings.maxUsers})`
                : partner?.connected
                  ? `${partner.name} connected (${participants.length}/${roomSettings.maxUsers})`
                  : partner?.reconnecting
                    ? `${partner.name} reconnecting…`
                    : `Waiting for viewers (${participants.length}/${roomSettings.maxUsers})`}
            </div>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.08] px-2.5 text-[11px] font-semibold text-white transition hover:border-white/25 hover:bg-white/15 active:scale-95 sm:gap-1.5 sm:px-3 sm:text-xs"
            >
              {copiedLink ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Link2 className="h-3.5 w-3.5 text-cinema-red" />
              )}
              <span>{copiedLink ? 'Copied' : 'Invite'}</span>
            </button>

            <button
              type="button"
              onClick={handleLeave}
              aria-label="Leave room"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-red-500/35 bg-red-500/15 px-2.5 text-[11px] font-semibold text-red-100 transition hover:bg-red-500/25 hover:text-white active:scale-95 sm:gap-1.5 sm:px-3 sm:text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden min-[400px]:inline">Leave</span>
            </button>
          </div>
        </div>

        {/* Reconnecting Banner */}
        {reconnecting && (
          <div className="flex items-center justify-center gap-2 border-t border-amber-500/25 bg-amber-950/60 px-4 py-1.5 text-xs text-amber-200">
            <WifiOff className="h-3.5 w-3.5" />
            Connection interrupted. Reconnecting to room {code}…
          </div>
        )}
      </header>

      {/* Main Theater Grid */}
      <main className="relative z-10 mx-auto grid w-full max-w-[1440px] gap-3 px-3 py-3 sm:gap-5 sm:px-6 sm:py-5 lg:grid-cols-12">
        {/* Left: Video Player & URL Bar */}
        <section className="flex flex-col gap-2.5 sm:gap-4 lg:col-span-8 xl:col-span-9">
          {/* Quick URL Bar (below video on mobile for huge edge-to-edge player, above on desktop) */}
          <form
            onSubmit={handleQuickLoad}
            className="order-3 flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-cinema-surface/80 p-2 sm:order-1 sm:flex-row sm:items-center sm:p-2.5"
          >
            <div className="relative flex-1">
              <Tv className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="Paste MP4, WebM, YouTube URL…"
                className="w-full rounded-xl bg-black/50 py-2 pl-9 pr-3 text-base text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cinema-red/35 sm:py-2.5 sm:text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={quickLoading}
                className="cinema-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-white sm:flex-none"
              >
                {quickLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                {quickUrl.trim() ? 'Load URL' : 'Browse / Paste'}
              </button>

              {screenShare.active && screenShare.hostClientId === clientId ? (
                <button
                  type="button"
                  onClick={stopScreenShare}
                  title="Stop live screen share"
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-400/50 bg-red-600 px-3 text-xs font-semibold text-white shadow-red-sm transition hover:brightness-110 active:scale-95 sm:h-9"
                >
                  <MonitorX className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span>Stop Share</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startScreenShare}
                  disabled={screenShare.active && screenShare.hostClientId !== clientId}
                  title="Share live screen & tab audio (WebRTC)"
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.08] px-3 text-xs font-semibold text-white transition hover:border-cinema-red/50 hover:bg-cinema-red/15 active:scale-95 disabled:opacity-45 sm:h-9"
                >
                  <MonitorUp className="h-4 w-4 text-cinema-red sm:h-3.5 sm:w-3.5" />
                  <span className="sm:hidden">Share</span>
                  <span className="hidden sm:inline">Share Screen</span>
                </button>
              )}

              {media && !screenShare.active && (
                <button
                  type="button"
                  onClick={handleClearMedia}
                  title="Clear current media"
                  aria-label="Clear current media"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-zinc-200 transition hover:bg-red-500/20 hover:text-red-200 active:scale-95 sm:h-9 sm:w-9"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </form>

          {/* Video Stage */}
          <div className="order-1 sm:order-2">
            {screenShare.active ? (
              <ScreenSharePlayer
                socket={socketRef.current}
                isPresenter={screenShare.hostClientId === clientId && Boolean(localScreenStream)}
                localStream={localScreenStream}
                presenterClientId={screenShare.hostClientId}
                presenterName={screenShare.hostName}
                otherParticipants={otherParticipants}
                onStopSharing={stopScreenShare}
                reactions={reactions}
                onFullscreenChange={setPlayerFullscreen}
                renderFullscreenOverlay={() => (
                  <FloatingChatWidget
                    isFullscreen
                    isOpen={floatingChatOpen}
                    onToggleOpen={() => setFloatingChatOpen((prev) => !prev)}
                    unreadCount={unreadFloating}
                    messages={messages}
                    clientId={clientId}
                    onSendMessage={sendChatText}
                    onReaction={handleReaction}
                    voice={voice}
                  />
                )}
              />
            ) : (
              <UniversalPlayer
                media={media}
                remoteCommand={remoteCommand}
                onUserAction={handleUserAction}
                onHeartbeat={handleHeartbeat}
                onRequestSync={handleRequestSync}
                onOpenMediaModal={() => setMediaModalOpen(true)}
                getExpectedTime={getExpectedTime}
                reactions={reactions}
                onFullscreenChange={setPlayerFullscreen}
                renderFullscreenOverlay={() => (
                  <FloatingChatWidget
                    isFullscreen
                    isOpen={floatingChatOpen}
                    onToggleOpen={() => setFloatingChatOpen((prev) => !prev)}
                    unreadCount={unreadFloating}
                    messages={messages}
                    clientId={clientId}
                    onSendMessage={sendChatText}
                    onReaction={handleReaction}
                    voice={voice}
                  />
                )}
              />
            )}
          </div>

          {/* Player Footer Strip: Sync Status, Voice & Quick Reactions */}
          <div className="order-2 flex flex-col gap-2 rounded-2xl border border-white/[0.08] bg-cinema-surface/80 px-2.5 py-2.5 sm:order-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/35 px-2 py-1 text-[11px] text-zinc-200">
                {connected ? (
                  <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span className="font-semibold">
                  {connected ? 'Synced' : 'Offline'}
                </span>
                {rttMs !== null && connected && (
                  <span className="font-mono text-[10px] text-zinc-400">{rttMs}ms</span>
                )}
              </span>

              {media && (
                <button
                  type="button"
                  onClick={handleRequestSync}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-white/[0.07] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15 active:scale-95 sm:min-h-0 sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-[11px]"
                >
                  <RefreshCw className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                  Resync
                </button>
              )}

              {/* Live Voice Call Controls */}
              {voice.inVoice ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={voice.toggleMute}
                    title={voice.isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 sm:min-h-0 sm:rounded-lg sm:px-2.5 sm:py-1 sm:text-[11px] ${
                      voice.isMuted
                        ? 'border-red-500/50 bg-red-500/25 text-red-100'
                        : 'border-emerald-500/50 bg-emerald-500/20 text-emerald-100'
                    }`}
                  >
                    {voice.isMuted ? (
                      <MicOff className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    ) : (
                      <Mic className="h-3.5 w-3.5 animate-pulse sm:h-3 sm:w-3" />
                    )}
                    {voice.isMuted ? 'Muted' : 'Mic ON'}
                  </button>
                  <button
                    type="button"
                    onClick={voice.leaveVoice}
                    title="Leave Voice Call"
                    aria-label="Leave Voice Call"
                    className="inline-flex min-h-[34px] items-center justify-center rounded-xl border border-red-500/40 bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500 active:scale-95 sm:min-h-0 sm:rounded-lg sm:px-2 sm:py-1 sm:text-[11px]"
                  >
                    <PhoneOff className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={voice.joinVoice}
                  disabled={voice.joiningVoice}
                  title="Talk live with your friends while watching"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25 active:scale-95 disabled:opacity-50 sm:min-h-0 sm:rounded-lg sm:border-white/12 sm:bg-white/[0.05] sm:px-2.5 sm:py-1 sm:text-[11px] sm:text-zinc-200"
                >
                  {voice.joiningVoice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin sm:h-3 sm:w-3" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-emerald-400 sm:h-3 sm:w-3" />
                  )}
                  Voice
                  {voice.voiceMembers.length > 0 && (
                    <span className="ml-0.5 rounded-full bg-emerald-500/30 px-1.5 font-mono text-[10px] text-emerald-200">
                      {voice.voiceMembers.length}
                    </span>
                  )}
                </button>
              )}

              {voice.audioBlocked && (
                <button
                  type="button"
                  onClick={voice.unlockVoiceAudio}
                  className="inline-flex items-center gap-1 rounded-lg bg-cinema-red px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Tap to Hear Voice
                </button>
              )}

              {/* Floating Always-On-Top Mini Chat (Desktop Chrome/Edge PiP + popup fallback) */}
              <button
                type="button"
                onClick={handleToggleMiniChat}
                title="Open floating always-on-top Mini Chat over fullscreen video"
                className={`hidden items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition sm:inline-flex ${
                  pipWindow
                    ? 'border-cinema-red/50 bg-cinema-red/20 text-red-200'
                    : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:border-white/25 hover:text-white'
                }`}
              >
                <PopoutChatIcon active={Boolean(pipWindow)} />
                {pipWindow ? 'Close Mini Chat' : 'Mini Chat'}
              </button>

              {lastSyncNote && (
                <span className="rounded-full bg-cinema-red/15 px-2.5 py-0.5 text-[11px] font-medium text-red-200 animate-fade-in-fast">
                  {lastSyncNote}
                </span>
              )}
            </div>

            {/* Floating Reactions Bar (single-row horizontal scroll on tiny phones) */}
            <div className="flex items-center justify-between gap-1 overflow-x-auto no-scrollbar sm:justify-end">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleReaction(emoji)}
                  title={`Send ${emoji}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.03] text-lg transition hover:scale-125 hover:bg-white/10 active:scale-90 sm:h-8 sm:w-8 sm:bg-transparent sm:text-base"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Pending Requests Banner peeks automatically on mobile too (Host Only) */}
          {isHost && pendingRequests.length > 0 && (
            <div className="order-4 rounded-2xl border border-cinema-red/40 bg-[#1a0b0e]/95 p-3 shadow-red-sm lg:hidden">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-red-200">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-cinema-red" />
                  {pendingRequests.length} Join Request{pendingRequests.length > 1 ? 's' : ''}
                </span>
              </div>
              <div className="space-y-1.5">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-2"
                  >
                    <span className="truncate text-xs font-semibold text-white">{req.name}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApproveRequest(req.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white active:scale-95"
                      >
                        <UserCheck className="h-3 w-3" />
                        Allow
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectRequest(req.id)}
                        className="inline-flex items-center justify-center rounded-lg border border-red-500/35 bg-red-500/15 p-1.5 text-red-300 active:scale-95"
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right Sidebar: Viewers, Host Controls, Private Chat & Activity */}
        <aside className="flex flex-col gap-4 lg:col-span-4 xl:col-span-3">
          {/* Desktop Pending Join Requests Card (Host Only) */}
          {isHost && pendingRequests.length > 0 && (
            <div className="hidden rounded-2xl border border-cinema-red/40 bg-[#1a0b0e]/90 p-4 shadow-red-sm lg:block">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-red-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-cinema-red" />
                  Join Requests
                </div>
                <span className="rounded-full bg-cinema-red px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                  {pendingRequests.length}
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-2"
                  >
                    <span className="truncate text-xs font-semibold text-white">{req.name}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleApproveRequest(req.id)}
                        title="Allow viewer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-500"
                      >
                        <UserCheck className="h-3 w-3" />
                        Allow
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectRequest(req.id)}
                        title="Reject viewer"
                        className="inline-flex items-center justify-center rounded-lg border border-red-500/35 bg-red-500/15 p-1 text-red-300 transition hover:bg-red-500/30 hover:text-white"
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Desktop Private Room Viewers & Host Controls (on mobile this lives inside the Viewers tab!) */}
          <div className="hidden rounded-2xl border border-white/[0.08] bg-cinema-surface/80 p-4 lg:block">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Users className="h-3.5 w-3.5 text-cinema-red" />
                Private Room
                {roomSettings.locked && (
                  <Lock className="h-3 w-3 text-amber-400" title="Room locked" />
                )}
              </div>
              <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-300">
                {participants.length} / {roomSettings.maxUsers}
              </span>
            </div>

            {/* Host Controls Bar (Lock / Approval Lobby) */}
            {isHost && (
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleLock}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${roomSettings.locked
                      ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                >
                  {roomSettings.locked ? (
                    <Lock className="h-3 w-3" />
                  ) : (
                    <Unlock className="h-3 w-3" />
                  )}
                  {roomSettings.locked ? 'Locked' : 'Lock Room'}
                </button>
                <button
                  type="button"
                  onClick={handleToggleApproval}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${roomSettings.approvalRequired
                      ? 'border-cinema-red/45 bg-cinema-red/15 text-red-200'
                      : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {roomSettings.approvalRequired ? 'Lobby ON' : 'Approval'}
                </button>
              </div>
            )}

            <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-0.5">
              {participants.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/35 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${p.isSelf
                          ? 'bg-cinema-red/20 text-cinema-red ring-1 ring-cinema-red/40'
                          : 'bg-white/10 text-white ring-1 ring-white/20'
                        }`}
                    >
                      {(p.name || 'V').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-xs font-semibold text-white">
                        <span className="truncate">{p.name}</span>
                        {p.role === 'host' && (
                          <Crown className="h-3 w-3 shrink-0 text-amber-400" title="Host" />
                        )}
                        {voice.voiceMembers.includes(p.id) && (
                          <Mic className="h-3 w-3 shrink-0 text-emerald-400" title="In Voice Chat" />
                        )}
                        {p.isSelf && (
                          <span className="shrink-0 font-normal text-zinc-400">(You)</span>
                        )}
                      </p>
                      <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                        {p.role === 'host' ? 'Host' : 'Viewer'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isHost && !p.isSelf && (
                      <button
                        type="button"
                        onClick={() => handleKickViewer(p.id, p.name)}
                        title={`Remove & block ${p.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/25 bg-red-500/10 px-2 py-1 text-[10px] font-semibold text-red-300 transition hover:bg-red-500/25 hover:text-white"
                      >
                        <UserMinus className="h-3 w-3" />
                        Kick
                      </button>
                    )}
                    <span
                      className={`h-2 w-2 rounded-full ${p.connected
                          ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                          : 'bg-amber-400 animate-pulse'
                        }`}
                      title={p.connected ? 'Connected' : 'Reconnecting'}
                    />
                  </div>
                </div>
              ))}

              {participants.length < roomSettings.maxUsers && (
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex w-full items-center justify-between rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-3 py-2 text-left transition hover:border-cinema-red/50 hover:bg-cinema-red/5"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-white/20 text-zinc-500">
                      <Users className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-zinc-300">
                        {roomSettings.maxUsers - participants.length} Open Seat
                        {roomSettings.maxUsers - participants.length > 1 ? 's' : ''}
                      </p>
                      <p className="text-[10px] text-zinc-500">Tap to copy invite link</p>
                    </div>
                  </div>
                  <Copy className="h-3.5 w-3.5 text-zinc-500" />
                </button>
              )}
            </div>
          </div>

          {/* Tabbed Panel: Chat | Viewers (mobile) | Activity */}
          <div className="flex h-[340px] flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-cinema-surface/80 sm:h-[420px] lg:h-[calc(100vh-290px)] lg:min-h-[340px]">
            <div className="grid grid-cols-3 border-b border-white/[0.07] p-1 lg:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setSideTab('chat');
                  setUnreadChat(0);
                }}
                className={`relative inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition lg:py-2 ${sideTab === 'chat'
                    ? 'bg-cinema-elevated text-white'
                    : 'text-zinc-400 hover:text-white'
                  }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Chat
                {sideTab !== 'chat' && unreadChat > 0 && (
                  <span className="h-2 w-2 rounded-full bg-cinema-red" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSideTab('viewers')}
                className={`relative inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition lg:hidden ${sideTab === 'viewers'
                    ? 'bg-cinema-elevated text-white'
                    : 'text-zinc-400 hover:text-white'
                  }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>
                  {participants.length}/{roomSettings.maxUsers}
                </span>
                {isHost && pendingRequests.length > 0 && (
                  <span className="h-2 w-2 rounded-full bg-cinema-red animate-pulse" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSideTab('activity')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition lg:py-2 ${sideTab === 'activity'
                    ? 'bg-cinema-elevated text-white'
                    : 'text-zinc-400 hover:text-white'
                  }`}
              >
                <Activity className="h-3.5 w-3.5" />
                Activity
              </button>
            </div>

            {sideTab === 'viewers' ? (
              <div className="flex-1 space-y-3 overflow-y-auto p-3.5 lg:hidden">
                {isHost && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleToggleLock}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition active:scale-95 ${roomSettings.locked
                          ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-black/30 text-zinc-300'
                        }`}
                    >
                      {roomSettings.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                      {roomSettings.locked ? 'Locked' : 'Lock Room'}
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleApproval}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition active:scale-95 ${roomSettings.approvalRequired
                          ? 'border-cinema-red/45 bg-cinema-red/15 text-red-200'
                          : 'border-white/10 bg-black/30 text-zinc-300'
                        }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {roomSettings.approvalRequired ? 'Lobby ON' : 'Approval'}
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  {participants.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/35 px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${p.isSelf
                              ? 'bg-cinema-red/20 text-cinema-red ring-1 ring-cinema-red/40'
                              : 'bg-white/10 text-white ring-1 ring-white/20'
                            }`}
                        >
                          {(p.name || 'V').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1 truncate text-xs font-semibold text-white">
                            <span className="truncate">{p.name}</span>
                            {p.role === 'host' && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                            {p.isSelf && <span className="shrink-0 font-normal text-zinc-400">(You)</span>}
                          </p>
                          <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                            {p.connected ? (p.role === 'host' ? 'Host · Online' : 'Viewer · Online') : 'Reconnecting…'}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {isHost && !p.isSelf && (
                          <button
                            type="button"
                            onClick={() => handleKickViewer(p.id, p.name)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 active:scale-95"
                          >
                            <UserMinus className="h-3 w-3" />
                            Kick
                          </button>
                        )}
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${p.connected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400 animate-pulse'
                            }`}
                        />
                      </div>
                    </div>
                  ))}
                  {participants.length < roomSettings.maxUsers && (
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="flex w-full items-center justify-between rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-3 py-2.5 text-left active:scale-[0.99]"
                    >
                      <span className="text-xs font-medium text-zinc-300">
                        + Invite friends ({roomSettings.maxUsers - participants.length} open)
                      </span>
                      <Copy className="h-3.5 w-3.5 text-zinc-400" />
                    </button>
                  )}
                </div>
              </div>
            ) : sideTab === 'chat' ? (
              <>
                <div className="relative flex-1 overflow-hidden">
                  <div
                    ref={chatListRef}
                    onScroll={() => {
                      const el = chatListRef.current;
                      if (!el) return;
                      const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
                      chatNearBottomRef.current = nearBottom;
                      if (nearBottom) setShowJumpLatest(false);
                    }}
                    className="h-full space-y-2.5 overflow-y-auto overscroll-contain p-3.5"
                  >
                    {messages.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center text-center text-xs text-zinc-500">
                        <MessageSquare className="mb-2 h-6 w-6 text-zinc-600" />
                        <p>No messages yet.</p>
                        <p className="mt-0.5 text-[11px]">Private messages stay in this room only.</p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = msg.clientId === clientId;
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                          >
                            <span className="mb-0.5 px-1 text-[10px] text-zinc-500">
                              {isMine ? 'You' : msg.senderName}
                            </span>
                            <div
                              className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${isMine
                                  ? 'rounded-br-sm bg-cinema-red text-white'
                                  : 'rounded-bl-sm bg-white/[0.08] text-zinc-100'
                                }`}
                            >
                              {msg.text}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {showJumpLatest && (
                    <button
                      type="button"
                      onClick={() => scrollSidebarChatToBottom(true)}
                      className="absolute bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-cinema-red px-3 py-1 text-[11px] font-semibold text-white shadow-lg"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                      Latest messages
                    </button>
                  )}
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="flex items-center gap-2 border-t border-white/[0.07] p-2.5"
                >
                  <input
                    type="text"
                    maxLength={500}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send a message…"
                    className="flex-1 rounded-xl bg-black/50 px-3 py-2 text-base text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cinema-red/35 sm:text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    aria-label="Send message"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cinema-red text-white transition hover:brightness-110 active:scale-95 disabled:opacity-40 sm:h-8 sm:w-8"
                  >
                    <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 space-y-2 overflow-y-auto p-3.5">
                {activity.length === 0 ? (
                  <p className="text-center text-xs text-zinc-500">No activity yet.</p>
                ) : (
                  [...activity].reverse().map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.05] bg-black/30 px-3 py-2 text-[11px]"
                    >
                      <span className="text-zinc-300 leading-snug">{item.text}</span>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                        {new Date(item.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Stylish Creator Credit Footer on Room Page */}
      <footer className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-col items-center justify-center gap-2 px-4 pb-8 pt-2 sm:flex-row sm:justify-between sm:px-6">
        <CreatorBadge variant="pill" />
        <span className="text-[11px] text-zinc-500">
          CineSync · Private Watch Party
        </span>
      </footer>

      <MediaModal
        isOpen={mediaModalOpen}
        onClose={() => setMediaModalOpen(false)}
        onSelectMedia={handleSelectMedia}
      />

      <MiniChatPortal
        pipWindow={pipWindow}
        onClose={() => {
          if (pipWindow && !pipWindow.closed) pipWindow.close();
          setPipWindow(null);
        }}
        code={code}
        clientId={clientId}
        messages={messages}
        onSendMessage={sendChatText}
        onReaction={handleReaction}
        voice={voice}
      />

      {/* In-Page Floating Chat (works on BOTH Laptop & Phone; rendered inside player when fullscreen) */}
      {!playerFullscreen && (
        <FloatingChatWidget
          isOpen={floatingChatOpen}
          onToggleOpen={() => setFloatingChatOpen((prev) => !prev)}
          unreadCount={unreadFloating}
          messages={messages}
          clientId={clientId}
          onSendMessage={sendChatText}
          onReaction={handleReaction}
          voice={voice}
          onPopoutDesktop={handleToggleMiniChat}
          isPopoutOpen={Boolean(pipWindow)}
        />
      )}
    </div>
  );
}
