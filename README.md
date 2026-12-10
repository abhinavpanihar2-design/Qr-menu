# QR MENU PRO

Subscription SaaS for restaurants: digital menu, table QR codes, cash ordering, kitchen screen and an interactive **3D Food Builder** where customers remove/add ingredients and see the model change.

**Stack:** React + Vite + TypeScript + Tailwind · Three.js / React Three Fiber · Node.js + Express · PostgreSQL · Razorpay · sharp · qrcode

---
## Quick start on Windows (PowerShell)

### 1. Prerequisites
- Node.js 20 or 22 LTS: https://nodejs.org
- PostgreSQL 14+ for Windows: https://www.postgresql.org/download/windows/ (remember the `postgres` password you set; keep port 5432)

### 2. Extract and install
```powershell
cd C:\path\to\QR_MENU_PRO_COMPLETE
npm run install:all
```
(`sharp` downloads a prebuilt binary; internet is required for the first install.)

### 3. Create the database
Open **SQL Shell (psql)** from the Start menu (or run `& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres`) and run:
```sql
CREATE USER qrmenu WITH PASSWORD 'choose-a-password';
CREATE DATABASE qrmenu_pro OWNER qrmenu;
\q
```

### 4. Configure environment
```powershell
Copy-Item server\.env.example server\.env
notepad server\.env
```
Set `DATABASE_URL=postgres://qrmenu:choose-a-password@localhost:5432/qrmenu_pro` and a `JWT_SECRET`:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
Leave `PAYMENTS_DEV_MODE=true` for local testing (simulated payments, clearly labelled, no money).

### 5. Migrate, then run (two terminals)
```powershell
npm run migrate
npm run dev:server     # terminal 1 -> http://localhost:4000
npm run dev:client     # terminal 2 -> http://localhost:5173
```
Open **http://localhost:5173**. The first page is Sign up / Sign in.

### 6. Try the flow
Sign up → choose a plan → "Simulate successful payment" → create restaurant → **Menu Items → Add item → Burger** (loads the 8-layer burger with extras) → *Add to Menu* → **Table QR → Add table** → open the table's link (or scan it) → order → **Kitchen**.

### Testing QR codes on your phone
QR codes encode `PUBLIC_APP_URL`. `localhost` only works on your PC. Find your PC's IP (`ipconfig`), then in `server\.env` set `PUBLIC_APP_URL=http://192.168.x.x:5173` and `CLIENT_URL` to the same, restart the server, and allow Node through Windows Firewall. Phone and PC must be on the same Wi-Fi. Camera on phones may require HTTPS only for some features; viewing the menu works over HTTP.

---
## Real Razorpay payments
1. Razorpay Dashboard → API Keys. Put `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `server\.env`. When keys exist, dev/simulated mode is disabled automatically.
2. Webhook (recommended, covers closed browser tabs): add `https://YOUR-DOMAIN/api/subscription/webhook`, events `payment.captured`, `order.paid`, `payment.failed`; copy the secret into `RAZORPAY_WEBHOOK_SECRET`.
3. Subscription starts **only** after the server verifies the HMAC signature (or a verified webhook). Amounts come from the server (₹349 / ₹749), never from the browser. Secret keys are never sent to the frontend.
4. Use Razorpay *test* keys first. Live payments need your Razorpay KYC to be complete.

## Production / deployment (single server)
```powershell
npm run build            # builds client/dist
$env:NODE_ENV="production"; npm start
```
The Express server serves `client/dist` and the API on one port (`PORT`). Put it behind HTTPS (Caddy, nginx, Cloudflare, or a host like Render/Railway/a VPS). Set `NODE_ENV=production`, a strong `JWT_SECRET`, `CLIENT_URL`/`PUBLIC_APP_URL` to your https domain, and Razorpay keys. Dev payments are impossible in production. Back up PostgreSQL and the `server/uploads` folder (uploaded images/models live there; use object storage on hosts with ephemeral disks).

## Vercel deployment

The repository-root `vercel.json` deploys the Vite frontend and the Express API together. Set the Vercel project's Root Directory to the repository root, not `client` or `server`, so the build can access both packages and `api/index.mjs`. Configure the Neon `DATABASE_URL`, a strong `JWT_SECRET` (at least 16 characters), `CLIENT_URL` and `PUBLIC_APP_URL` for the deployed domain, and the Razorpay credentials when payments are enabled.

Apply the SQL migrations once as a separate, controlled deployment step against the intended database before routing traffic to a new release. The Vercel API handler never runs migrations during requests. Back up the database before applying migrations. The migration runner serializes concurrent runs and rolls back on failure.

Vercel's filesystem is not persistent: media API requests return 503 and `/uploads` is not served by Express there. Image uploads, Image Studio, and GLB uploads require persistent media storage before they can work on Vercel. Local and single-server deployments retain filesystem uploads.

## 3D models
- **Built-in burger:** modular, procedurally generated Three.js geometry (each ingredient = its own mesh; extras add layers; reordering ingredients reorders the stack). No external asset or licence involved.
- **Your own GLB:** Menu item → 3D model → **GLB**. The server validates the glTF-binary header, version, length and that it is self-contained. Then use the pencil on each ingredient to map it to mesh names found in the file. Mapped meshes show/hide with the ingredient; unmapped meshes always show.
- **Limitations (honest):** no licensed photoreal burger GLB is bundled, so the default model is stylised, not photographic like the reference picture. Only the burger has a built-in model; pizza/sandwich/pasta work today via GLB upload + mapping. An *extra* can only appear visually in a GLB if you map it to its own mesh.

## Other notes
- **Passwords reset:** no email provider is bundled. The reset link prints in the server console; connect SES/Resend/SendGrid in `server/src/routes/auth.js` before going live.
- **Background removal** requires a remove.bg key (`REMOVE_BG_API_KEY`); otherwise the option is disabled in the UI. There is no fake AI.
- **Orders are cash only.** Customer orders never touch Razorpay.
- Staff accounts (Settings → Staff) can open only the Kitchen screen.
- Real-time updates use polling (kitchen every 4 s, orders every 8 s, guest tracking every 5 s).

## Commands
| Command | What |
|---|---|
| `npm run install:all` | install server + client |
| `npm run migrate` | apply SQL migrations |
| `npm run dev:server` / `dev:client` | development |
| `npm run build` / `npm start` | production |
| `npm run check` | backend syntax+DB check, frontend typecheck |
| `npm test` | backend E2E API tests (needs a **throwaway** DB and `PAYMENTS_DEV_MODE=true`) |
| `python tests/ui_test.py http://localhost:4000` | browser E2E (Playwright) against a built app |

See `TESTING.md` for what was tested.
