# Tesla Media Hub (`luciaz-tesla-play`)

Self-hosted in-car passenger entertainment hub for Tesla vehicles, built with Next.js (App Router), MongoDB, Server-Sent Events (SSE), and Docker + Cloudflare Tunnel.

Designed from [`tesla_media_hub_system_design.md`](./tesla_media_hub_system_design.md):
- **Drive-Mode Fullscreen Gate (`/`)**: Launches via YouTube's external redirect (`youtube.com/redirect?q=.../hub`) to unlock Tesla's Fullscreen Overlay mode while driving (no Park gear required).
- **Dual-Mode Car Dashboard (`/hub`)**:
  - **Direct YouTube Mode**: Open `youtube.com` or `m.youtube.com` inside the Fullscreen Overlay window (supports personal YouTube login).
  - **Companion QR Remote Mode**: Displays a 4-digit Room Code, locally generated QR code, YouTube Embed player with auto-advance queue, Theater View toggle with an always-available Floating Home button, and direct link paste input.
- **Canvas Player (WebCodecs)**: When the car browser supports WebCodecs, the hub plays videos without a `<video>` element. The server resolves an H.264 + AAC stream with `youtubei.js` and proxies byte ranges same-origin (`/api/stream/[videoId]/[kind]`); the browser demuxes and decodes with `mediabunny`, draws frames on a `<canvas>`, and plays audio through Web Audio. Any failure falls back to the YouTube embed for that video.
- **Passenger Mobile Remote (`/remote`)**: Mobile-first interface to paste YouTube links from a phone, play immediately or queue videos, and control Play/Pause/Next in real time via SSE.
- **Bilingual UI**: Switch between English (`EN`) and Thai (`ไทย`) at any time.

---

## Quick Start (Local Development)

Runs with zero external database setup when `MONGODB_URI` is omitted (uses in-memory room store), or connects to MongoDB when `MONGODB_URI` is set:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`:
- `/` — Entry Gate (Fullscreen Trick)
- `/hub` — Tesla Screen Dashboard
- `/remote` — Passenger Mobile Remote

## Verification Commands

```bash
npm run typecheck
npm test
npm run build
```

---

## Self-Hosted Docker & Cloudflare Tunnel Deployment

1. Copy `.env.example` to `.env` and fill in your values:
   ```bash
   cp .env.example .env
   ```
   - `PUBLIC_URL` / `NEXT_PUBLIC_PUBLIC_URL`: Your public Cloudflare Tunnel HTTPS domain (e.g. `https://hub.yourdomain.com`).
   - `CLOUDFLARE_TUNNEL_TOKEN`: Tunnel token from **Cloudflare Zero Trust Dashboard → Networks → Tunnels**.
   - *(Optional — for Sign in with Phone)* `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (OAuth Client type: **TVs and Limited Input devices**), and `AUTH_SESSION_SECRET` (`openssl rand -hex 32`).
   - *(Optional — to limit who can use the hub)* `ACCESS_PASSCODE`: a shared passcode. Each browser enters it once at `/access` and keeps a cookie for a year; phones that scan a hub's QR code can use that room's remote without it. Changing it signs everyone out.
2. In Cloudflare Zero Trust, configure the tunnel's **Public Hostname**:
   - **Service Type:** `HTTP`
   - **URL:** `app:3000`
   - Enable **Always Use HTTPS** on Cloudflare.
3. Start the stack:
   ```bash
   docker compose up -d --build
   ```
4. Check health:
   ```bash
   curl http://localhost:3000/api/health
   ```
