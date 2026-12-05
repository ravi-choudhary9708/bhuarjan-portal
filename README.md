# Bhuarjan Portal

Bihar Land Acquisition Compensation & Disbursement Tracking Platform (Madhubani Check-Slip 6 workflow).

## Local Development

```bash
# Install dependencies (root, client, server)
npm install
npm --prefix client install
npm --prefix server install

# Run API (:5000) + Vite dev server (:5173)
npm run dev
```

Demo accounts (when `ENABLE_DEMO_MODE` is not `false`, password `demo123`):
- Beneficiary: `9876543210`
- DLAO Officer: `officer@bhuarjan.bihar.gov.in`
- District Magistrate: `dm@bhuarjan.bihar.gov.in`

## Tests & Build

```bash
npm run build
npm test
```

## Production Deployment

1. Copy `.env.example` to `.env` (or configure environment variables in your host):
   - **Required**: `NODE_ENV=production` and a strong `JWT_SECRET` (`>= 16` chars).
   - **Demo vs. Real Mode**:
     - For a **public demo/showcase**, set `ENABLE_DEMO_MODE=true`.
     - For **real operations**, keep `ENABLE_DEMO_MODE=false` (default in production) so sample `demo123` accounts are neither seeded nor exposed, then provision users via CLI:
       ```bash
       npm run user:create -- --identifier "officer@example.gov.in" --password "StrongPassword123" --role officer --name "Officer Name" --anchal "Madhubani HQ"
       ```
   - **Persistent Storage**: Mount a persistent volume and set `BHUARJAN_DB_PATH` and `BHUARJAN_UPLOADS_DIR` onto it so SQLite data and uploaded PDFs survive redeploys.
   - **Reverse Proxy / HTTPS**: Terminate TLS at Nginx/Caddy/Cloudflare/PaaS load balancer and keep `TRUST_PROXY=1`. Set `CORS_ORIGIN` if the frontend is served from a different domain.
2. Build and start as a single service:
   ```bash
   npm run build
   npm start
   ```
   Express automatically serves `client/dist` and handles SPA routing while keeping `/api/*` isolated.
3. Verify healthcheck: `GET /api/health` returns `200 { status: "ok" }` when SQLite is reachable.
