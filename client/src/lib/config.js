// When VITE_SERVER_URL is empty, requests go to the same origin (production single-service deploy
// or Vite dev proxy). Set VITE_SERVER_URL when deploying frontend & backend separately.
export const SERVER_URL = (import.meta.env.VITE_SERVER_URL || '').replace(/\/$/, '');

export const ROOM_CODE_REGEX = /^\d{6}$/;

const CLIENT_ID_KEY = 'cinesync_client_id';
const USER_NAME_KEY = 'cinesync_display_name';

export function getOrCreateClientId() {
  try {
    let existing = sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9-]{8,64}$/.test(existing)) return existing;
    existing =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `cs-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem(CLIENT_ID_KEY, existing);
    return existing;
  } catch {
    return `cs-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function getSavedDisplayName() {
  try {
    return localStorage.getItem(USER_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name) {
  try {
    const cleaned = String(name || '').trim().slice(0, 28);
    if (cleaned) localStorage.setItem(USER_NAME_KEY, cleaned);
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s.toString().padStart(2, '0');
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${ss}`;
  }
  return `${m}:${ss}`;
}

export function buildInviteUrl(code) {
  return `${window.location.origin}/room/${code}`;
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${SERVER_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = { ok: false, error: 'Invalid server response.' };
  }

  return { status: response.status, ok: response.ok, data };
}

export const SAMPLE_MEDIA = [
  {
    label: 'Big Buck Bunny (MP4)',
    tag: 'Full Sync · 1080p',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  },
  {
    label: 'Sintel Trailer (MP4)',
    tag: 'Full Sync · Open Movie',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
  },
  {
    label: 'Tears of Steel (MP4)',
    tag: 'Full Sync · Sci-Fi Short',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
  },
  {
    label: 'Elephants Dream (MP4)',
    tag: 'Full Sync · Blender Short',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
  },
];

export const REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '🍿', '👏', '😢'];
