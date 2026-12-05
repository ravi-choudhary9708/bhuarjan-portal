# Bhuarjan Portal

Bihar Land Acquisition Compensation & Disbursement Tracking Platform (Madhubani Check-Slip 6 workflow).

Supports **Microsoft SQL Server (MSSQL / SSMS)**, **PostgreSQL**, and **SQLite** (local dev fallback).

## Local Development

```bash
# Install dependencies (root, client, server)
npm install
npm --prefix client install
npm --prefix server install

# Run API (:5000) + Vite dev server (:5173)
npm run dev
```

### Connecting to Microsoft SQL Server (SSMS)
1. In **SQL Server Configuration Manager**, enable **TCP/IP** (port `1433`) and restart the SQL Server service.
2. In **SSMS**, ensure **SQL Server and Windows Authentication mode** is enabled (Server Properties → Security), create a SQL login (or use `sa`), and run:
   ```sql
   CREATE DATABASE bhuarjan;
   ```
3. Set `MSSQL_URL` in `.env`:
   ```env
   MSSQL_URL=mssql://sa:YourStrongPass123@127.0.0.1:1433/bhuarjan?encrypt=false&trustServerCertificate=true
   ```
4. Start the app (`npm run dev`) or seed sample data (`npm run seed`). Tables (`dbo.users`, `dbo.claims`, `dbo.documents`, `dbo.audit_logs`) are created automatically on startup and visible in SSMS.

## Tests & Build

```bash
npm run build
npm test
```

## Production Deployment

1. Copy `.env.example` to `.env` and set `NODE_ENV=production`, a strong `JWT_SECRET` (`>= 16` chars), and your database connection string (`MSSQL_URL` or `DATABASE_URL`).
2. Keep `ENABLE_DEMO_MODE=false` for real operations and create user accounts via CLI:
   ```bash
   npm run user:create -- --identifier "dm@madhubani.gov.in" --password "StrongPassword123" --role dm --name "District Magistrate" --anchal "Madhubani District"
   ```
3. **Docker Compose**:
   - **MSSQL 2022** (needs >= 2 GB RAM): `sudo docker-compose -f docker-compose.mssql.yml up -d --build` (after creating the `bhuarjan` DB or setting `MSSQL_SA_PASSWORD`).
   - **PostgreSQL 16**: `sudo docker-compose up -d --build`.
4. **Health Check**: `GET /api/health` returns `200 { status: "ok", database: "mssql" | "postgres" }`.
