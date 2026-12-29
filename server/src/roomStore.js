import crypto from 'node:crypto';

export const ROOM_CODE_REGEX = /^\d{6}$/;
export const MIN_USERS_PER_ROOM = 2;
export const MAX_USERS_ALLOWED = 10;
export const DEFAULT_MAX_USERS = 2;

export function clampMaxUsers(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_MAX_USERS;
  return Math.min(MAX_USERS_ALLOWED, Math.max(MIN_USERS_PER_ROOM, Math.round(num)));
}

const ROOM_IDLE_TTL_MS = Number(process.env.ROOM_IDLE_TTL_MS) || 6 * 60 * 60 * 1000;
const DISCONNECT_GRACE_MS = Number(process.env.DISCONNECT_GRACE_MS) || 45 * 1000;

/**
 * In-memory private room store.
 * Intentionally provides NO listing/directory method to preserve strict privacy.
 */
class RoomStore {
  constructor() {
    /** @type {Map<string, object>} */
    this.rooms = new Map();
    this.cleanupTimer = setInterval(() => this.cleanup(), 30_000);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  generateUniqueCode() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = crypto.randomInt(100000, 1000000).toString();
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Unable to generate a unique room code. Please try again.');
  }

  createRoom({ hostName = 'Host', hostClientId, maxUsers = DEFAULT_MAX_USERS, approvalRequired = false }) {
    const code = this.generateUniqueCode();
    const now = Date.now();
    const room = {
      code,
      createdAt: now,
      lastActivityAt: now,
      hostClientId,
      maxUsers: clampMaxUsers(maxUsers),
      locked: false,
      approvalRequired: Boolean(approvalRequired),
      /** @type {Set<string>} clientIds kicked/banned from this room */
      bannedClientIds: new Set(),
      /** @type {Map<string, object>} waiting lobby requests keyed by clientId */
      pendingRequests: new Map(),
      /** @type {Map<string, object>} keyed by clientId */
      participants: new Map(),
      media: null,
      playback: {
        isPlaying: false,
        currentTime: 0,
        playbackRate: 1,
        updatedAt: now,
        version: 0,
        updatedBy: null,
      },
      screenShare: {
        active: false,
        hostClientId: null,
        hostName: null,
        startedAt: null,
      },
      /** @type {Set<string>} clientIds currently in voice chat */
      voiceMembers: new Set(),
      messages: [],
      activity: [
        {
          id: crypto.randomUUID(),
          type: 'system',
          text: `Private room ${code} created`,
          timestamp: now,
        },
      ],
    };

    this.rooms.set(code, room);
    return room;
  }

  getRoom(code) {
    if (!ROOM_CODE_REGEX.test(String(code || ''))) return null;
    return this.rooms.get(String(code)) || null;
  }

  /**
   * Prune expired disconnected seats from a room.
   */
  pruneDisconnectedSeats(room, now = Date.now()) {
    let changed = false;
    for (const [clientId, participant] of room.participants.entries()) {
      if (!participant.connected && participant.disconnectedAt) {
        if (now - participant.disconnectedAt > DISCONNECT_GRACE_MS) {
          room.participants.delete(clientId);
          changed = true;
        }
      }
    }
    return changed;
  }

  getEffectiveParticipantCount(room) {
    this.pruneDisconnectedSeats(room);
    return room.participants.size;
  }

  canJoin(room, clientId) {
    this.pruneDisconnectedSeats(room);
    if (clientId && room.bannedClientIds.has(clientId)) {
      return {
        ok: false,
        reason: 'ROOM_BANNED',
        message: 'You were removed from this room by the host and cannot rejoin.',
      };
    }
    if (clientId && room.participants.has(clientId)) {
      return { ok: true, isRejoin: true };
    }
    if (room.locked && clientId !== room.hostClientId) {
      return {
        ok: false,
        reason: 'ROOM_LOCKED',
        message: 'This room is currently locked by the host. Ask them to unlock it to join.',
      };
    }
    if (room.participants.size >= room.maxUsers) {
      return {
        ok: false,
        reason: 'ROOM_FULL',
        message: `This private room is full (${room.maxUsers}/${room.maxUsers} viewers).`,
      };
    }
    const needsApproval =
      room.approvalRequired &&
      clientId !== room.hostClientId &&
      room.participants.size > 0;
    return { ok: true, isRejoin: false, needsApproval };
  }

  addPendingRequest(room, { clientId, socketId, name }) {
    const now = Date.now();
    const req = {
      clientId,
      socketId,
      name: sanitizeName(name) || 'Guest',
      requestedAt: now,
    };
    room.pendingRequests.set(clientId, req);
    room.lastActivityAt = now;
    return req;
  }

  removePendingRequest(room, clientId) {
    return room.pendingRequests.delete(clientId);
  }

  removePendingBySocket(code, socketId) {
    const room = this.getRoom(code);
    if (!room) return null;
    for (const [clientId, req] of room.pendingRequests.entries()) {
      if (req.socketId === socketId) {
        room.pendingRequests.delete(clientId);
        return { room, request: req };
      }
    }
    return null;
  }

  serializePending(room) {
    return Array.from(room.pendingRequests.values()).map((r) => ({
      id: r.clientId,
      name: r.name,
      requestedAt: r.requestedAt,
    }));
  }

  banAndRemoveParticipant(room, targetClientId) {
    const participant = room.participants.get(targetClientId);
    room.pendingRequests.delete(targetClientId);
    room.voiceMembers.delete(targetClientId);
    room.bannedClientIds.add(targetClientId);
    if (participant) {
      room.participants.delete(targetClientId);
    }
    room.lastActivityAt = Date.now();
    return participant || null;
  }

  joinParticipant(room, { clientId, socketId, name }) {
    const now = Date.now();
    this.pruneDisconnectedSeats(room, now);
    room.lastActivityAt = now;

    if (room.bannedClientIds.has(clientId)) {
      return null;
    }

    const existing = room.participants.get(clientId);
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      existing.disconnectedAt = null;
      existing.lastSeenAt = now;
      if (name) existing.name = sanitizeName(name);
      room.pendingRequests.delete(clientId);
      return { participant: existing, isRejoin: true, isNewUser: false };
    }

    if (room.participants.size >= room.maxUsers) {
      return null;
    }

    const isHost = room.participants.size === 0 || room.hostClientId === clientId;
    if (isHost) {
      room.hostClientId = clientId;
    }

    const participant = {
      clientId,
      socketId,
      name: sanitizeName(name) || (isHost ? 'Host' : 'Guest'),
      role: isHost ? 'host' : 'guest',
      connected: true,
      joinedAt: now,
      lastSeenAt: now,
      disconnectedAt: null,
    };

    room.participants.set(clientId, participant);
    room.pendingRequests.delete(clientId);
    return { participant, isRejoin: false, isNewUser: true };
  }

  markDisconnected(code, socketId) {
    const room = this.getRoom(code);
    if (!room) return null;
    const now = Date.now();

    for (const participant of room.participants.values()) {
      if (participant.socketId === socketId) {
        participant.connected = false;
        participant.disconnectedAt = now;
        participant.socketId = null;
        room.lastActivityAt = now;
        return { room, participant };
      }
    }
    return null;
  }

  removeParticipant(code, clientId, socketId) {
    const room = this.getRoom(code);
    if (!room) return null;
    const participant = room.participants.get(clientId);
    if (!participant) return null;
    if (socketId && participant.socketId && participant.socketId !== socketId) {
      return null;
    }

    room.participants.delete(clientId);
    room.voiceMembers.delete(clientId);
    room.lastActivityAt = Date.now();

    // Transfer host role if the other participant is still present
    if (room.hostClientId === clientId && room.participants.size > 0) {
      const nextHost = room.participants.values().next().value;
      if (nextHost) {
        nextHost.role = 'host';
        room.hostClientId = nextHost.clientId;
      }
    }

    // Keep empty rooms alive briefly? No, clean up explicitly vacated empty rooms after idle TTL,
    // or remove immediately if no participants remain so room codes aren't left dangling.
    const destroyed = room.participants.size === 0;
    if (destroyed) {
      this.rooms.delete(code);
    }

    return { room, participant, destroyed };
  }

  getComputedPlayback(room, now = Date.now()) {
    const { isPlaying, currentTime, playbackRate, updatedAt, version, updatedBy } = room.playback;
    const elapsedSeconds = isPlaying ? Math.max(0, (now - updatedAt) / 1000) * playbackRate : 0;
    return {
      isPlaying,
      currentTime: Math.max(0, currentTime + elapsedSeconds),
      playbackRate,
      updatedAt,
      serverTime: now,
      version,
      updatedBy,
    };
  }

  updatePlayback(room, { isPlaying, currentTime, playbackRate, updatedBy }) {
    const now = Date.now();
    const nextRate =
      typeof playbackRate === 'number' && Number.isFinite(playbackRate)
        ? Math.min(2, Math.max(0.25, playbackRate))
        : room.playback.playbackRate;

    const currentComputed = this.getComputedPlayback(room, now).currentTime;
    const nextTime =
      typeof currentTime === 'number' && Number.isFinite(currentTime) && currentTime >= 0
        ? currentTime
        : currentComputed;

    const nextPlaying = typeof isPlaying === 'boolean' ? isPlaying : room.playback.isPlaying;

    room.playback = {
      isPlaying: nextPlaying,
      currentTime: nextTime,
      playbackRate: nextRate,
      updatedAt: now,
      version: room.playback.version + 1,
      updatedBy,
    };
    room.lastActivityAt = now;

    return this.getComputedPlayback(room, now);
  }

  setMedia(room, media, updatedBy) {
    const now = Date.now();
    room.media = media
      ? {
          ...media,
          setBy: updatedBy,
          setAt: now,
        }
      : null;
    room.playback = {
      isPlaying: false,
      currentTime: 0,
      playbackRate: 1,
      updatedAt: now,
      version: room.playback.version + 1,
      updatedBy,
    };
    room.lastActivityAt = now;
    return {
      media: room.media,
      playback: this.getComputedPlayback(room, now),
    };
  }

  addActivity(room, entry) {
    const item = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      ...entry,
    };
    room.activity.push(item);
    if (room.activity.length > 40) {
      room.activity.shift();
    }
    return item;
  }

  addMessage(room, { clientId, senderName, text }) {
    const cleanText = String(text || '').trim().slice(0, 500);
    if (!cleanText) return null;
    const message = {
      id: crypto.randomUUID(),
      clientId,
      senderName: sanitizeName(senderName) || 'Viewer',
      text: cleanText,
      timestamp: Date.now(),
    };
    room.messages.push(message);
    if (room.messages.length > 100) {
      room.messages.shift();
    }
    room.lastActivityAt = message.timestamp;
    return message;
  }

  setScreenShare(room, { active, hostClientId = null, hostName = null }) {
    const now = Date.now();
    room.screenShare = active
      ? {
          active: true,
          hostClientId,
          hostName: sanitizeName(hostName) || 'Host',
          startedAt: now,
        }
      : {
          active: false,
          hostClientId: null,
          hostName: null,
          startedAt: null,
        };
    room.lastActivityAt = now;
    return room.screenShare;
  }

  serializeRoom(room, viewerClientId) {
    this.pruneDisconnectedSeats(room);
    const participants = Array.from(room.participants.values()).map((p) => ({
      id: p.clientId,
      name: p.name,
      role: p.role,
      connected: p.connected,
      isSelf: p.clientId === viewerClientId,
      inVoice: room.voiceMembers.has(p.clientId),
      joinedAt: p.joinedAt,
      reconnecting: !p.connected && Boolean(p.disconnectedAt),
    }));

    const isHostViewer = room.hostClientId === viewerClientId;

    return {
      code: room.code,
      createdAt: room.createdAt,
      maxUsers: room.maxUsers,
      locked: room.locked,
      approvalRequired: room.approvalRequired,
      participants,
      voiceMembers: Array.from(room.voiceMembers),
      pendingRequests: isHostViewer ? this.serializePending(room) : [],
      media: room.media,
      playback: this.getComputedPlayback(room),
      screenShare: room.screenShare,
      messages: room.messages.slice(-50),
      activity: room.activity.slice(-20),
    };
  }

  cleanup() {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      this.pruneDisconnectedSeats(room, now);
      const hasConnected = Array.from(room.participants.values()).some((p) => p.connected);
      const isIdleExpired = now - room.lastActivityAt > ROOM_IDLE_TTL_MS;
      const isEmptyAbandoned = room.participants.size === 0 && now - room.lastActivityAt > 15 * 60 * 1000;

      if (isIdleExpired || (!hasConnected && isEmptyAbandoned)) {
        this.rooms.delete(code);
      }
    }
  }

  destroy() {
    clearInterval(this.cleanupTimer);
  }
}

export function sanitizeName(name) {
  const cleaned = String(name || '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 28);
  return cleaned;
}

export function generateClientId() {
  return crypto.randomUUID();
}

export const roomStore = new RoomStore();
