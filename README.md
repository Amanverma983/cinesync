# CineSync

**CineSync** is a private, two-person movie watch party web application with a Netflix-inspired dark interface, strict 2-viewer room privacy, a universal media player, and real-time WebSocket playback synchronization.

## Features

- **Private 2-Person Rooms** — Cryptographically random 6-digit room codes, shareable invite links (`/room/123456`), strict server-side 2-viewer cap (3rd viewer is rejected), and zero public room directory.
- **Real-Time Synchronization** — Built on Socket.IO over WebSockets with monotonic server version numbers, measured clock-offset compensation, anti-loop suppression guards, drift correction heartbeats, late-join catch-up, and reconnect grace windows.
- **Universal Media Player**
  - Direct **MP4, WebM, OGG, MOV, M4V** URLs in a custom cinematic HTML5 video player (desktop, Android Chrome, and iOS Safari `playsInline` + native fullscreen fallback).
  - **YouTube** URLs synced via the official YouTube IFrame API (`youtube-nocookie.com`).
  - **Vimeo, Dailymotion & permitted external websites** embedded safely when framing headers allow.
  - **Honest restriction handling** — A safe, SSRF-protected `/api/media/inspect` endpoint checks `X-Frame-Options`, `Content-Security-Policy: frame-ancestors`, and known DRM services (Netflix, Prime Video, Disney+, Max, Hulu, etc.) and explains clearly why embedding or sync is blocked. CineSync never bypasses DRM, authentication, or third-party embedding policies.
- **In-Room Extras** — Copy room code & invite link buttons, live partner connection status, private ephemeral chat, sync activity log, floating emoji reactions, keyboard shortcuts (`Space`/`K`, `J`/`←`, `L`/`→`, `M`, `F`), and instant leave-room cleanup.

## Project Structure

```text
cinesync/
├── package.json              # Root dev/build/start scripts
├── Dockerfile                # Multi-stage production container
├── render.yaml               # Render single-service blueprint
├── server/                   # Node.js + Express + Socket.IO backend
│   ├── .env.example
│   └── src/
│       ├── index.js          # HTTP API, rate limiting, Socket.IO sync server
│       ├── roomStore.js      # In-memory private room store (no directory)
│       └── mediaInspector.js # Safe SSRF-protected URL & header inspector
└── client/                   # React + Vite + Tailwind CSS frontend
    ├── .env.example
    └── src/
        ├── App.jsx
        ├── pages/
        │   ├── LandingPage.jsx
        │   └── RoomPage.jsx
        ├── components/
        │   ├── BrandLogo.jsx
        │   ├── MediaModal.jsx
        │   ├── ToastContainer.jsx
        │   ├── UniversalPlayer.jsx
        │   └── YouTubeSyncPlayer.jsx
        └── lib/
            ├── config.js
            └── socket.js
```

## Local Setup

Requires **Node.js 18+**.

1. **Install all dependencies** (root, server, and client):
   ```bash
   npm run install:all
   ```

2. **Create environment files** (optional for local dev — sensible defaults are built in):
   ```bash
   cp server/.env.example server/.env
   cp client/.env.example client/.env
   ```

3. **Start both server and client in development mode**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API & Socket.IO: `http://localhost:4000`
   - Vite automatically proxies `/api` and `/socket.io` (WebSockets included) to port `4000`.

4. **Production build (single-service mode)**:
   ```bash
   npm run build
   npm start
   ```
   In production mode, Express serves the built `client/dist` SPA alongside `/api/*` and `/socket.io/*` on `http://localhost:4000`.

## Environment Variables

### Server (`server/.env`)
| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | Port for Express + Socket.IO |
| `NODE_ENV` | `development` | `development` or `production` |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Comma-separated allowed frontend origin(s) for CORS/WebSockets |
| `TRUST_PROXY` | `true` (in prod) | Enable when deployed behind Render, Railway, Fly.io, or Nginx |
| `ROOM_IDLE_TTL_MS` | `21600000` | Idle room cleanup timeout (default: 6 hours) |
| `DISCONNECT_GRACE_MS` | `45000` | Grace period for temporary disconnects/refreshes to reclaim their seat |

### Client (`client/.env`)
| Variable | Default | Description |
| --- | --- | --- |
| `VITE_SERVER_URL` | *(empty)* | Leave blank for same-origin/proxy mode. Set to your backend URL (e.g. `https://cinesync-api.onrender.com`) when hosting frontend and backend separately. |

## Deployment Options

### Option 1: Single Service on Render / Railway / Fly.io (Recommended)
1. Push this repo to GitHub.
2. On **Render**, create a **Blueprint** (uses `render.yaml`) or a **Web Service** with:
   - **Build Command:** `npm --prefix server install --omit=dev && npm --prefix client install --include=dev && npm --prefix client run build`
   - **Start Command:** `npm --prefix server start`
   - **Health Check Path:** `/api/health`
3. Set `NODE_ENV=production` and `CLIENT_ORIGIN=https://your-app.onrender.com`.

### Option 2: Docker
```bash
docker build -t cinesync .
docker run -p 4000:4000 -e CLIENT_ORIGIN=https://your-domain.com cinesync
```

### Option 3: Split Deploy (Vercel frontend + Render/Railway backend)
1. Deploy `server/` as a Web Service on Render or Railway with `CLIENT_ORIGIN=https://your-frontend.vercel.app`.
2. Deploy `client/` on Vercel:
   - Root Directory: `client`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Environment Variable: `VITE_SERVER_URL=https://your-backend.onrender.com`
3. Add a SPA rewrite rule in Vercel (`vercel.json`) so `/room/123456` loads `index.html`:
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```

## Security & Sync Notes

- **No public room directory:** The server exposes no endpoint to enumerate active rooms.
- **Rate limiting:** Room creation and lookup endpoints are rate-limited to deter brute-force 6-digit code scanning.
- **SSRF protection:** `/api/media/inspect` rejects non-HTTP(S) schemes, `localhost`, `.local`, and private/link-local IPv4/IPv6 addresses.
- **Note on persistence:** Rooms are stored in memory for simplicity and ephemeral privacy. For multi-instance horizontal scaling, swap `roomStore` for Redis and add `@socket.io/redis-adapter`.
