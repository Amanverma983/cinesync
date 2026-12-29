import { io } from 'socket.io-client';
import { SERVER_URL } from './config.js';

export function createSyncSocket() {
  return io(SERVER_URL || undefined, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  });
}
