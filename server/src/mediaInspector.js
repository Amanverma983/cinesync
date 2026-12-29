import dns from 'node:dns/promises';
import net from 'node:net';

const DIRECT_VIDEO_EXTENSIONS = /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|#|$)/i;

const KNOWN_DRM_DOMAINS = [
  { pattern: /(^|\.)netflix\.com$/i, name: 'Netflix' },
  { pattern: /(^|\.)disneyplus\.com$/i, name: 'Disney+' },
  { pattern: /(^|\.)primevideo\.com$/i, name: 'Prime Video' },
  { pattern: /(^|\.)amazon\.(com|co\.uk|in|de|ca)\/.*video/i, name: 'Prime Video' },
  { pattern: /(^|\.)hulu\.com$/i, name: 'Hulu' },
  { pattern: /(^|\.)max\.com$/i, name: 'Max' },
  { pattern: /(^|\.)hbomax\.com$/i, name: 'Max' },
  { pattern: /(^|\.)tv\.apple\.com$/i, name: 'Apple TV+' },
  { pattern: /(^|\.)hotstar\.com$/i, name: 'Hotstar' },
  { pattern: /(^|\.)jiocinema\.com$/i, name: 'JioCinema' },
  { pattern: /(^|\.)sonyliv\.com$/i, name: 'SonyLIV' },
  { pattern: /(^|\.)crunchyroll\.com$/i, name: 'Crunchyroll' },
  { pattern: /(^|\.)peacocktv\.com$/i, name: 'Peacock' },
  { pattern: /(^|\.)paramountplus\.com$/i, name: 'Paramount+' },
];

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.') ||
      normalized.startsWith('::ffff:0.')
    ) {
      return true;
    }
    if (normalized.startsWith('::ffff:172.')) {
      const octet = Number(normalized.split('.')[1]);
      if (octet >= 16 && octet <= 31) return true;
    }
    return false;
  }

  return true;
}

export function validateExternalUrl(rawUrl) {
  let trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Please paste a video or website URL.' };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'That does not look like a valid URL.' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { valid: false, error: 'Only http:// and https:// URLs are supported.' };
  }

  if (!parsed.hostname || parsed.hostname === 'localhost' || parsed.hostname.endsWith('.local')) {
    return { valid: false, error: 'Local or private network URLs are not permitted.' };
  }

  return { valid: true, url: parsed };
}

function extractYouTubeId(url) {
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      const id = url.searchParams.get('v');
      return id && /^[\w-]{6,20}$/.test(id) ? id : null;
    }
    const embedMatch = url.pathname.match(/^\/(embed|shorts|live)\/([\w-]{6,20})/);
    if (embedMatch) return embedMatch[2];
  }
  return null;
}

function extractVimeoId(url) {
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (host === 'vimeo.com') {
    const match = url.pathname.match(/^\/(\d{5,15})/);
    return match ? match[1] : null;
  }
  if (host === 'player.vimeo.com') {
    const match = url.pathname.match(/^\/video\/(\d{5,15})/);
    return match ? match[1] : null;
  }
  return null;
}

function extractDailymotionId(url) {
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (host === 'dai.ly') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id && /^[a-z0-9]+$/i.test(id) ? id : null;
  }
  if (host === 'dailymotion.com') {
    const match = url.pathname.match(/\/video\/([a-z0-9]+)/i);
    return match ? match[1] : null;
  }
  return null;
}

function extractGoogleDriveId(url) {
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (host !== 'drive.google.com') return null;
  const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch) return fileMatch[1];
  const idParam = url.searchParams.get('id');
  if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) return idParam;
  return null;
}

function normalizeDropboxDirectUrl(url) {
  const host = url.hostname.replace(/^www\./i, '').toLowerCase();
  if (host !== 'dropbox.com' && host !== 'dl.dropboxusercontent.com') return null;
  const copy = new URL(url.toString());
  copy.searchParams.delete('dl');
  copy.searchParams.set('raw', '1');
  return copy.toString();
}

function matchDrmService(url) {
  const hostAndPath = `${url.hostname}${url.pathname}`;
  for (const service of KNOWN_DRM_DOMAINS) {
    if (service.pattern.test(url.hostname) || service.pattern.test(hostAndPath)) {
      return service.name;
    }
  }
  return null;
}

function checkFrameBlockingHeaders(xFrameOptions, csp) {
  if (xFrameOptions) {
    const xfo = xFrameOptions.toLowerCase();
    if (xfo.includes('deny') || xfo.includes('sameorigin')) {
      return `This website sets X-Frame-Options: ${xFrameOptions}, which blocks embedding on other sites.`;
    }
  }

  if (csp) {
    const directives = csp.split(';').map((d) => d.trim());
    const frameAncestors = directives.find((d) => d.toLowerCase().startsWith('frame-ancestors'));
    if (frameAncestors) {
      const lower = frameAncestors.toLowerCase();
      if (lower.includes("'none'") || (lower.includes("'self'") && !lower.includes('*'))) {
        return `This website's Content-Security-Policy (${frameAncestors}) restricts embedding on external sites.`;
      }
    }
  }

  return null;
}

async function resolveSafeHost(hostname) {
  if (net.isIP(hostname)) {
    return !isPrivateIp(hostname);
  }
  try {
    const addresses = await dns.lookup(hostname, { all: true });
    if (!addresses.length) return false;
    return addresses.every((addr) => !isPrivateIp(addr.address));
  } catch {
    return false;
  }
}

export async function inspectMediaUrl(rawUrl) {
  const validated = validateExternalUrl(rawUrl);
  if (!validated.valid) {
    return {
      ok: false,
      error: validated.error,
    };
  }

  const parsed = validated.url;
  const href = parsed.toString();

  // Check known DRM / subscription streaming platforms first
  const drmService = matchDrmService(parsed);
  if (drmService) {
    return {
      ok: true,
      type: 'unsupported',
      sourceUrl: href,
      embedUrl: null,
      title: `${drmService} (Unsupported)`,
      syncSupport: 'none',
      embedBlocked: true,
      message: `${drmService} uses DRM protection and account authentication, so it cannot be embedded or synchronized inside CineSync. CineSync does not bypass DRM or third-party restrictions. Try a direct MP4/WebM link or an embeddable video instead.`,
    };
  }

  // YouTube (embeddable via youtube-nocookie IFrame API)
  const ytId = extractYouTubeId(parsed);
  if (ytId) {
    return {
      ok: true,
      type: 'youtube',
      provider: 'YouTube',
      videoId: ytId,
      sourceUrl: href,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1`,
      title: `YouTube Video (${ytId})`,
      syncSupport: 'full',
      embedBlocked: false,
      message: 'YouTube embed loaded. Real-time play, pause, and seek sync uses the official YouTube IFrame API.',
    };
  }

  // Vimeo
  const vimeoId = extractVimeoId(parsed);
  if (vimeoId) {
    return {
      ok: true,
      type: 'vimeo',
      provider: 'Vimeo',
      videoId: vimeoId,
      sourceUrl: href,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}?title=0&byline=0&portrait=0`,
      title: `Vimeo Video (${vimeoId})`,
      syncSupport: 'partial',
      embedBlocked: false,
      message: 'Vimeo embed loaded. Automatic sync is limited on external embeds—use direct MP4/WebM or YouTube for full frame-accurate sync.',
    };
  }

  // Dailymotion
  const dmId = extractDailymotionId(parsed);
  if (dmId) {
    return {
      ok: true,
      type: 'embed',
      provider: 'Dailymotion',
      sourceUrl: href,
      embedUrl: `https://www.dailymotion.com/embed/video/${dmId}`,
      title: `Dailymotion Video (${dmId})`,
      syncSupport: 'limited',
      embedBlocked: false,
      message: 'Dailymotion embed loaded. Cross-origin iframe controls limit automatic play/pause sync.',
    };
  }

  // Google Drive shared video link -> preview embed
  const gdriveId = extractGoogleDriveId(parsed);
  if (gdriveId) {
    return {
      ok: true,
      type: 'embed',
      provider: 'Google Drive',
      videoId: gdriveId,
      sourceUrl: href,
      embedUrl: `https://drive.google.com/file/d/${gdriveId}/preview`,
      title: `Google Drive Video`,
      syncSupport: 'limited',
      embedBlocked: false,
      message: 'Google Drive preview loaded. Make sure sharing is set to "Anyone with the link" so both viewers can watch.',
    };
  }

  // Dropbox shared video link -> direct HTML5 video stream
  const dropboxDirect = normalizeDropboxDirectUrl(parsed);
  if (dropboxDirect) {
    const fileName = decodeURIComponent(parsed.pathname.split('/').pop() || 'Dropbox Video')
      .replace(/\.(mp4|webm|ogg|ogv|mov|m4v)$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    return {
      ok: true,
      type: 'direct',
      provider: 'Dropbox Video',
      sourceUrl: href,
      embedUrl: dropboxDirect,
      title: fileName || 'Dropbox Video',
      syncSupport: 'full',
      embedBlocked: false,
      message: 'Dropbox direct stream ready with full real-time HTML5 synchronization.',
    };
  }

  // Direct video extension fast-path
  if (DIRECT_VIDEO_EXTENSIONS.test(parsed.pathname + parsed.search)) {
    const fileName = decodeURIComponent(parsed.pathname.split('/').pop() || 'Direct Video')
      .replace(/\.(mp4|webm|ogg|ogv|mov|m4v)$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    return {
      ok: true,
      type: 'direct',
      provider: 'HTML5 Video',
      sourceUrl: href,
      embedUrl: href,
      title: fileName || 'Direct Video Stream',
      syncSupport: 'full',
      embedBlocked: false,
      message: 'Direct video URL ready with full real-time HTML5 synchronization.',
    };
  }

  // Reject HLS/DASH clearly with helpful note if user pastes .m3u8/.mpd
  if (/\.(m3u8|mpd)(\?|#|$)/i.test(parsed.pathname + parsed.search)) {
    return {
      ok: true,
      type: 'unsupported',
      sourceUrl: href,
      embedUrl: null,
      title: 'Adaptive Stream (Not Directly Supported)',
      syncSupport: 'none',
      embedBlocked: true,
      message: 'This URL points to an HLS/DASH manifest (.m3u8 / .mpd). CineSync currently uses the native HTML5 video player, which supports MP4, WebM, and OGG across Chrome, Android, and iOS. (Safari plays HLS natively, but cross-browser sync requires MP4/WebM.)',
    };
  }

  // Safe header inspection for unknown URLs (SSRF-protected)
  const isSafeHost = await resolveSafeHost(parsed.hostname);
  if (!isSafeHost) {
    return {
      ok: false,
      error: 'That hostname resolves to a private or unreachable network address and cannot be loaded.',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let response;
    try {
      response = await fetch(href, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'CineSync-MediaInspector/1.0',
        },
      });
      // Some servers reject HEAD with 405/403; retry briefly with a tiny ranged GET
      if (response.status === 405 || response.status === 501) {
        response = await fetch(href, {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
          headers: {
            Range: 'bytes=0-1',
            'User-Agent': 'CineSync-MediaInspector/1.0',
          },
        });
      }
    } finally {
      clearTimeout(timer);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const xfo = response.headers.get('x-frame-options');
    const csp = response.headers.get('content-security-policy');

    if (contentType.startsWith('video/')) {
      return {
        ok: true,
        type: 'direct',
        provider: 'HTML5 Video',
        sourceUrl: href,
        embedUrl: href,
        title: parsed.hostname,
        syncSupport: 'full',
        embedBlocked: false,
        message: 'Video stream detected with full real-time HTML5 synchronization.',
      };
    }

    const blockReason = checkFrameBlockingHeaders(xfo, csp);
    if (blockReason) {
      return {
        ok: true,
        type: 'embed-blocked',
        provider: parsed.hostname,
        sourceUrl: href,
        embedUrl: null,
        title: parsed.hostname,
        syncSupport: 'none',
        embedBlocked: true,
        message: `${blockReason} CineSync respects third-party embedding rules and cannot display this page in an iframe.`,
      };
    }

    return {
      ok: true,
      type: 'embed',
      provider: parsed.hostname,
      sourceUrl: href,
      embedUrl: href,
      title: parsed.hostname,
      syncSupport: 'limited',
      embedBlocked: false,
      message: 'External website embed loaded. Note: cross-origin embeds may block framing in your browser or prevent synchronized playback.',
    };
  } catch {
    // Could not inspect headers (timeout, CORS/TLS edge case, or bot shield).
    // Still allow user to attempt safe iframe embedding with a transparent warning.
    return {
      ok: true,
      type: 'embed',
      provider: parsed.hostname,
      sourceUrl: href,
      embedUrl: href,
      title: parsed.hostname,
      syncSupport: 'limited',
      embedBlocked: false,
      message: 'Could not verify embedding headers ahead of time. Attempting to embed—if the site stays blank or shows an error, that website blocks embedding.',
    };
  }
}

export function classifyMediaForSync(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const validated = validateExternalUrl(payload.sourceUrl || payload.embedUrl);
  if (!validated.valid) return null;

  const allowedTypes = new Set(['direct', 'youtube', 'vimeo', 'embed', 'unsupported', 'embed-blocked']);
  const type = allowedTypes.has(payload.type) ? payload.type : 'embed';

  return {
    type,
    provider: String(payload.provider || 'External').slice(0, 60),
    sourceUrl: validated.url.toString().slice(0, 2048),
    embedUrl: payload.embedUrl ? String(payload.embedUrl).slice(0, 2048) : null,
    videoId: payload.videoId ? String(payload.videoId).slice(0, 32) : null,
    title: String(payload.title || 'Shared Media').slice(0, 140),
    syncSupport: ['full', 'partial', 'limited', 'none'].includes(payload.syncSupport)
      ? payload.syncSupport
      : 'limited',
    embedBlocked: Boolean(payload.embedBlocked),
    message: payload.message ? String(payload.message).slice(0, 400) : '',
  };
}
