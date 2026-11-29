# METROPOLIS TYCOON 3D

Real-time online multiplayer 3D Monopoly tabletop web game for playing with friends via a single shareable link — inspired by **richup.io**, with zero AI bots and photorealistic procedural 3D rendering.

## Highlights

- **Humans-Only Richup.io-Style Multiplayer:**
  - Instant 1-click **"Create a Private Game"** with a shareable invite link (`/?room=XXXXXX`) and live invite preview showing friends already seated.
  - Custom appearance picker (8 player colors + 6 sculpted metallic die-cast 3D tokens), built-in Lobby Chat, Host Kick, and **Play Again (Rematch)** in the same room.
  - Full custom house rules in Lobby: **Max Players (2–6)**, **Starting Cash (\$1k–\$3k)**, **Turn Timer (30s–90s or Unlimited)**, **Double Rent on Full Set**, **Even Build Rule**, **Auction Unbought Properties** (15s live synchronized auction with `+3s` anti-snipe), **Vacation Cash (Free Parking Jackpot)**, **No Rent in Prison**, and **Allow Mortgaging**.
  - **Hover-to-Highlight Owned Tiles:** Hover over any friend's card in the HUD to illuminate all properties they own on the 3D board.
  - **Persistent `sessionToken` Reconnection:** Friends who refresh or lose Wi-Fi automatically reclaim their exact seat, cash, and deeds.
- **Single-Origin Architecture (`gateway.mjs`):** Serves both Next.js and Socket.io WebSockets on one port with zero CORS or mixed-content issues behind any HTTPS domain or tunnel.

## Running Locally (Unified Single-Origin)

```bash
npm install
npm run build
npm run start:global
```

Open `http://localhost:8080` (serves both Next.js and Socket.io WebSockets on one port).

## Permanent 24/7 Global URL Deployment

### Option A: One-Click Free Unified Hosting on Render.com (Recommended)
1. Push this folder (`metropolis-tycoon-3d`) to a GitHub repository.
2. On [Render](https://render.com) → **New → Blueprint** → connect your repo.
3. Render automatically reads [render.yaml](./render.yaml) and [Dockerfile](./Dockerfile), builds both `/server` and `/client`, and publishes a permanent global HTTPS + WSS URL (e.g. `https://metropolis-tycoon-3d.onrender.com`).
4. *(Optional)* Add `MONGODB_URI` in Render Environment Variables to persist rooms across restarts (otherwise it falls back cleanly to local JSON/in-memory storage).

### Option B: Railway or Fly.io (Single Container)
Deploy the root [Dockerfile](./Dockerfile) directly — Railway/Fly injects `PORT` automatically and routes both HTTPS and Socket.io WebSockets through `gateway.mjs`.

### Option C: Split Hosting (Vercel Frontend + Render Backend)
- Deploy `/server` to Render (`npm install && npm run build`, `npm start`, `CLIENT_URL=https://your-app.vercel.app`).
- Deploy `/client` to Vercel (Root Directory: `client`, Environment Variable `NEXT_PUBLIC_SOCKET_URL=https://your-server.onrender.com`).
