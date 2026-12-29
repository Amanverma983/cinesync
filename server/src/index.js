import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { Server } from 'socket.io';
import {
  ROOM_CODE_REGEX,
  MAX_USERS_PER_ROOM,
  roomStore,
  sanitizeName,
  generateClientId,
} from './roomStore.js';
import { inspectMediaUrl, classifyMediaForSync } from './mediaInspector.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 4000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const TRUST_PROXY = process.env.TRUST_PROXY === 'true' || NODE_ENV === 'production';

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

function isOriginAllowed(origin) {
  if (!origin) return true; // Same-origin / server-to-server / curl
  if (NODE_ENV !== 'production') return true;
  if (allowedOrigins.includes('*')) return true;
  const normalized = origin.replace(/\/$/, '');
  return allowedOrigins.includes(normalized);
}

const app = express();
if (TRUST_PROXY) {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    // Disabled here so React can embed permitted YouTube/Vimeo/external iframes & load direct media URLs
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '32kb' }));

// Rate limiters to protect private room codes from brute-force guessing
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests. Please slow down and try again shortly.' },
});

const roomCreateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many rooms created recently. Please wait a minute.' },
});

const roomCheckLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many room join attempts. Please wait a moment.' },
});

app.use('/api', apiLimiter);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'cinesync-server',
    uptime: Math.floor(process.uptime()),
    timestamp: Date.now(),
  });
});

// Create a private two-person room
app.post('/api/rooms', roomCreateLimiter, (req, res) => {
  try {
    const rawName = sanitizeName(req.body?.name) || 'Host';
    const rawClientId = String(req.body?.clientId || '').trim();
    const clientId = rawClientId && /^[a-zA-Z0-9-]{8,64}$/.test(rawClientId)
      ? rawClientId
      : generateClientId();

    const room = roomStore.createRoom({
      hostName: rawName,
      hostClientId: clientId,
    });

    res.status(201).json({
      ok: true,
      code: room.code,
      clientId,
      maxUsers: MAX_USERS_PER_ROOM,
      invitePath: `/room/${room.code}`,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err.message || 'Could not create private room.',
    });
  }
});

// Validate a specific 6-digit room code (NO public directory endpoint exists)
app.get('/api/rooms/:code', roomCheckLimiter, (req, res) => {
  const code = String(req.params.code || '').trim();
  if (!ROOM_CODE_REGEX.test(code)) {
    return res.status(400).json({
      ok: false,
      error: 'ROOM_INVALID',
      message: 'Room code must be exactly 6 digits.',
    });
  }

  const room = roomStore.getRoom(code);
  if (!room) {
    return res.status(404).json({
      ok: false,
      error: 'ROOM_NOT_FOUND',
      message: 'No active private room matches that 6-digit code. It may have expired or been closed.',
    });
  }

  const clientId = String(req.query.clientId || '').trim();
  const check = roomStore.canJoin(room, clientId);
  if (!check.ok) {
    return res.status(403).json({
      ok: false,
      error: check.reason,
      message: check.message,
      occupancy: roomStore.getEffectiveParticipantCount(room),
      maxUsers: MAX_USERS_PER_ROOM,
    });
  }

  return res.json({
    ok: true,
    code: room.code,
    occupancy: roomStore.getEffectiveParticipantCount(room),
    maxUsers: MAX_USERS_PER_ROOM,
    isRejoin: check.isRejoin,
  });
});

// Safe URL inspection for universal media player
app.post('/api/media/inspect', async (req, res) => {
  try {
    const result = await inspectMediaUrl(req.body?.url);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch {
    return res.status(500).json({
      ok: false,
      error: 'Unable to inspect that URL right now. Please try again.',
    });
  }
});

// Serve built client in production (single-service deploy mode)
const clientDistPath = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

// Generic API 404
app.use('/api/*', (_req, res) => {
  res.status(404).json({ ok: false, error: 'Endpoint not found.' });
});

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin(origin, callback) {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error('Socket origin not allowed'));
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  pingInterval: 15000,
  pingTimeout: 10000,
});

function broadcastRoomPresence(room) {
  for (const participant of room.participants.values()) {
    if (participant.connected && participant.socketId) {
      io.to(participant.socketId).emit(
        'room:participants',
        roomStore.serializeRoom(room, participant.clientId).participants
      );
    }
  }
}

function getValidatedRoomMembership(socket) {
  const { roomCode, clientId } = socket.data || {};
  if (!roomCode || !clientId) return null;
  const room = roomStore.getRoom(roomCode);
  if (!room) return null;
  const participant = room.participants.get(clientId);
  if (!participant) return null;
  return { room, participant };
}

io.on('connection', (socket) => {
  // Join or rejoin a private room
  socket.on('room:join', (payload = {}, callback = () => {}) => {
    try {
      const code = String(payload.code || '').trim();
      const name = sanitizeName(payload.name) || 'Viewer';
      const rawClientId = String(payload.clientId || '').trim();
      const clientId =
        rawClientId && /^[a-zA-Z0-9-]{8,64}$/.test(rawClientId)
          ? rawClientId
          : generateClientId();

      if (!ROOM_CODE_REGEX.test(code)) {
        return callback({
          ok: false,
          error: 'ROOM_INVALID',
          message: 'Please enter a valid 6-digit room code.',
        });
      }

      const room = roomStore.getRoom(code);
      if (!room) {
        return callback({
          ok: false,
          error: 'ROOM_NOT_FOUND',
          message: 'Room not found. Double-check your 6-digit code or create a new private room.',
        });
      }

      const access = roomStore.canJoin(room, clientId);
      if (!access.ok) {
        return callback({
          ok: false,
          error: access.reason,
          message: access.message,
        });
      }

      // If socket was previously in another room, cleanly leave it first
      if (socket.data.roomCode && socket.data.roomCode !== code) {
        socket.leave(socket.data.roomCode);
      }

      const joined = roomStore.joinParticipant(room, {
        clientId,
        socketId: socket.id,
        name,
      });

      if (!joined) {
        return callback({
          ok: false,
          error: 'ROOM_FULL',
          message: 'This private room is full (maximum 2 viewers).',
        });
      }

      socket.join(code);
      socket.data.roomCode = code;
      socket.data.clientId = clientId;
      socket.data.name = joined.participant.name;

      const activityText = joined.isRejoin
        ? `${joined.participant.name} reconnected`
        : `${joined.participant.name} joined the room`;

      const activity = roomStore.addActivity(room, {
        type: joined.isRejoin ? 'reconnect' : 'join',
        text: activityText,
      });

      const snapshot = roomStore.serializeRoom(room, clientId);

      // Acknowledge joining user with authoritative state
      callback({
        ok: true,
        clientId,
        room: snapshot,
      });

      // Notify peer
      socket.to(code).emit('room:activity', activity);
      broadcastRoomPresence(room);
    } catch {
      callback({
        ok: false,
        error: 'JOIN_ERROR',
        message: 'Unexpected error while joining the room.',
      });
    }
  });

  // Update display name
  socket.on('user:rename', (payload = {}, callback = () => {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return callback({ ok: false });
    const nextName = sanitizeName(payload.name);
    if (!nextName) return callback({ ok: false });

    ctx.participant.name = nextName;
    socket.data.name = nextName;
    broadcastRoomPresence(ctx.room);
    callback({ ok: true, name: nextName });
  });

  // Set or change room media
  socket.on('media:set', (payload = {}, callback = () => {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return callback({ ok: false, error: 'Not in an active room.' });

    const media = payload.media === null ? null : classifyMediaForSync(payload.media);
    if (payload.media !== null && !media) {
      return callback({ ok: false, error: 'Invalid media payload.' });
    }

    const updated = roomStore.setMedia(ctx.room, media, ctx.participant.clientId);
    const activity = roomStore.addActivity(ctx.room, {
      type: 'media',
      text: media
        ? `${ctx.participant.name} loaded "${media.title}"`
        : `${ctx.participant.name} cleared the media player`,
    });

    io.to(ctx.room.code).emit('media:updated', {
      ...updated,
      originClientId: ctx.participant.clientId,
      originName: ctx.participant.name,
    });
    io.to(ctx.room.code).emit('room:activity', activity);
    callback({ ok: true, ...updated });
  });

  // Core real-time playback synchronization (play, pause, seek, rate)
  socket.on('sync:action', (payload = {}, callback = () => {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return callback({ ok: false });

    const { action, currentTime, isPlaying, playbackRate, eventId } = payload;
    const validActions = new Set(['play', 'pause', 'seek', 'rate', 'ended']);
    if (!validActions.has(action)) {
      return callback({ ok: false, error: 'Unknown sync action.' });
    }

    const nextPlaying =
      action === 'play'
        ? true
        : action === 'pause' || action === 'ended'
          ? false
          : typeof isPlaying === 'boolean'
            ? isPlaying
            : ctx.room.playback.isPlaying;

    const playback = roomStore.updatePlayback(ctx.room, {
      isPlaying: nextPlaying,
      currentTime: typeof currentTime === 'number' ? currentTime : undefined,
      playbackRate: typeof playbackRate === 'number' ? playbackRate : undefined,
      updatedBy: ctx.participant.clientId,
    });

    // Send canonical event ONLY to the peer to prevent echo / infinite loops
    socket.to(ctx.room.code).emit('sync:update', {
      action,
      playback,
      originClientId: ctx.participant.clientId,
      originName: ctx.participant.name,
      eventId: eventId || null,
    });

    callback({
      ok: true,
      playback,
      eventId: eventId || null,
    });
  });

  // Soft drift correction heartbeat (never forces loop; only updates if newer & peer drifts)
  socket.on('sync:heartbeat', (payload = {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return;
    if (typeof payload.currentTime !== 'number' || !Number.isFinite(payload.currentTime)) return;
    if (typeof payload.isPlaying !== 'boolean') return;

    // Only accept heartbeats matching the latest version to avoid stale overwrite
    if (
      typeof payload.version === 'number' &&
      payload.version < ctx.room.playback.version
    ) {
      return;
    }

    const now = Date.now();
    ctx.room.playback.currentTime = Math.max(0, payload.currentTime);
    ctx.room.playback.isPlaying = payload.isPlaying;
    ctx.room.playback.updatedAt = now;
    ctx.room.lastActivityAt = now;

    socket.to(ctx.room.code).emit('sync:drift', {
      playback: roomStore.getComputedPlayback(ctx.room, now),
      originClientId: ctx.participant.clientId,
    });
  });

  // Request fresh authoritative state (useful after tab wake / mobile background resume)
  socket.on('sync:request', (callback = () => {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return callback({ ok: false });
    callback({
      ok: true,
      playback: roomStore.getComputedPlayback(ctx.room),
      media: ctx.room.media,
    });
  });

  // Private latency ping
  socket.on('sync:ping', (sentAt, callback = () => {}) => {
    callback({ serverTime: Date.now(), sentAt });
  });

  // Private chat message inside the 2-person room
  socket.on('chat:send', (payload = {}, callback = () => {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return callback({ ok: false });

    const message = roomStore.addMessage(ctx.room, {
      clientId: ctx.participant.clientId,
      senderName: ctx.participant.name,
      text: payload.text,
    });

    if (!message) return callback({ ok: false });
    io.to(ctx.room.code).emit('chat:message', message);
    callback({ ok: true, message });
  });

  // Floating cinema emoji reaction
  socket.on('reaction:send', (payload = {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return;
    const allowed = new Set(['❤️', '🔥', '😂', '😮', '🍿', '👏', '😢']);
    const emoji = allowed.has(payload.emoji) ? payload.emoji : null;
    if (!emoji) return;

    io.to(ctx.room.code).emit('reaction:burst', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      emoji,
      senderName: ctx.participant.name,
      originClientId: ctx.participant.clientId,
    });
  });

  // Live WebRTC Screen Share (+ Tab Audio) signaling
  socket.on('screen:start', (callback = () => {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return callback({ ok: false, error: 'Not in an active room.' });

    const shareState = roomStore.setScreenShare(ctx.room, {
      active: true,
      hostClientId: ctx.participant.clientId,
      hostName: ctx.participant.name,
    });
    const activity = roomStore.addActivity(ctx.room, {
      type: 'screen',
      text: `${ctx.participant.name} started live screen share`,
    });

    io.to(ctx.room.code).emit('screen:started', shareState);
    io.to(ctx.room.code).emit('room:activity', activity);
    callback({ ok: true, screenShare: shareState });
  });

  socket.on('screen:stop', (callback = () => {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return callback({ ok: false });

    if (
      ctx.room.screenShare?.active &&
      ctx.room.screenShare.hostClientId === ctx.participant.clientId
    ) {
      const shareState = roomStore.setScreenShare(ctx.room, { active: false });
      const activity = roomStore.addActivity(ctx.room, {
        type: 'screen',
        text: `${ctx.participant.name} stopped screen share`,
      });
      io.to(ctx.room.code).emit('screen:stopped', shareState);
      io.to(ctx.room.code).emit('room:activity', activity);
    }
    callback({ ok: true });
  });

  // Viewer notifies presenter that its RTCPeerConnection is ready to receive an SDP offer
  socket.on('screen:ready', () => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx) return;
    if (!ctx.room.screenShare?.active) return;
    socket.to(ctx.room.code).emit('screen:viewer-ready', {
      viewerClientId: ctx.participant.clientId,
    });
  });

  socket.on('webrtc:offer', (payload = {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx || !payload?.sdp) return;
    socket.to(ctx.room.code).emit('webrtc:offer', {
      sdp: payload.sdp,
      originClientId: ctx.participant.clientId,
    });
  });

  socket.on('webrtc:answer', (payload = {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx || !payload?.sdp) return;
    socket.to(ctx.room.code).emit('webrtc:answer', {
      sdp: payload.sdp,
      originClientId: ctx.participant.clientId,
    });
  });

  socket.on('webrtc:ice-candidate', (payload = {}) => {
    const ctx = getValidatedRoomMembership(socket);
    if (!ctx || !payload?.candidate) return;
    socket.to(ctx.room.code).emit('webrtc:ice-candidate', {
      candidate: payload.candidate,
      originClientId: ctx.participant.clientId,
    });
  });

  // Explicit leave frees the seat immediately
  socket.on('room:leave', (callback = () => {}) => {
    const { roomCode, clientId } = socket.data || {};
    if (roomCode && clientId) {
      const left = roomStore.removeParticipant(roomCode, clientId, socket.id);
      socket.leave(roomCode);
      socket.data.roomCode = null;
      if (left && !left.destroyed) {
        if (left.room.screenShare?.active && left.room.screenShare.hostClientId === clientId) {
          const stopped = roomStore.setScreenShare(left.room, { active: false });
          io.to(roomCode).emit('screen:stopped', stopped);
        }
        const activity = roomStore.addActivity(left.room, {
          type: 'leave',
          text: `${left.participant.name} left the room`,
        });
        io.to(roomCode).emit('room:activity', activity);
        broadcastRoomPresence(left.room);
      }
    }
    callback({ ok: true });
  });

  // Temporary disconnect keeps the seat for DISCONNECT_GRACE_MS so refreshes reconnect cleanly
  socket.on('disconnect', () => {
    const { roomCode } = socket.data || {};
    if (!roomCode) return;

    const info = roomStore.markDisconnected(roomCode, socket.id);
    if (!info) return;

    if (
      info.room.screenShare?.active &&
      info.room.screenShare.hostClientId === info.participant.clientId
    ) {
      const stopped = roomStore.setScreenShare(info.room, { active: false });
      io.to(roomCode).emit('screen:stopped', stopped);
    }

    const activity = roomStore.addActivity(info.room, {
      type: 'disconnect',
      text: `${info.participant.name} temporarily disconnected`,
    });
    io.to(roomCode).emit('room:activity', activity);
    broadcastRoomPresence(info.room);
  });
});

// Clean shutdown
function shutdown() {
  roomStore.destroy();
  io.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, () => {
  console.log(`[CineSync] Server listening on http://localhost:${PORT} (${NODE_ENV})`);
});
