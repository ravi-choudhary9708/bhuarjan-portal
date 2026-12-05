# Bhuarjan Portal

Bihar Land Acquisition Compensation & Disbursement Tracking Platform (Madhubani Check-Slip 6 workflow).

## Local Development

```bash
# Install dependencies (root, client, server)
npm install
npm --prefix client install
npm --prefix server install

# Optional: connect to local PostgreSQL by creating .env with DATABASE_URL:
# DATABASE_URL=postgresql://postgres:yourpassword@127.0.0.1:5432/bhuarjan
# (If DATABASE_URL is omitted in local dev, it falls back to local SQLite in server/data/bhuarjan.db)

# Run API (:5000) + Vite dev server (:5173)
npm run dev
```

## Tests & Build

```bash
npm run build
npm test
```

## Production Deployment (PostgreSQL + Docker)

1. Copy `.env.example` to `.env` and set your variables:
   - **Required**: `NODE_ENV=production`, a strong `JWT_SECRET` (`>= 16` chars), and `DATABASE_URL` (`postgresql://...`).
   - **Demo vs. Real Mode**:
     - For a **public demo/showcase**, set `ENABLE_DEMO_MODE=true`.
     - For **real operations**, keep `ENABLE_DEMO_MODE=false` (default in production) so sample accounts are neither seeded nor exposed, then provision users via CLI:
       ```bash
       npm run user:create -- --identifier "officer@example.gov.in" --password "StrongPassword123" --role officer --name "Officer Name" --anchal "Madhubani HQ"
       ```
2. **Docker Compose (App + PostgreSQL 16)**:
   - Set `POSTGRES_PASSWORD` and `DATABASE_URL=postgresql://bhuarjan:<POSTGRES_PASSWORD>@postgres:5432/bhuarjan` in `.env`, then run:
     ```bash
     sudo mkdir -p /var/data/bhuarjan/pgdata /var/data/bhuarjan/uploads
     sudo docker compose up -d --build
     ```
   - Create users inside the running container:
     ```bash
     sudo docker exec -it bhuarjan npm run user:create -- --identifier "dm@madhubani.gov.in" --password "StrongPassword123" --role dm --name "District Magistrate" --anchal "Madhubani District"
     ```
3. **Health Check**: `GET /api/health` returns `200 { status: "ok", database: "postgres" }` when PostgreSQL is reachable.
