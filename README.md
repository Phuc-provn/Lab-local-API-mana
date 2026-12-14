# Internal Lab API Key Management System (LabKey Console)

A production-ready, self-hosted Full-Stack **Internal Lab API Key Management System** inspired by Google Cloud Console / AI Studio API key management, built for on-premise lab deployment.

---

## Architecture & Tech Stack

- **Backend:** Python 3.11, FastAPI, SQLAlchemy 2.0 (Async), Pydantic v2, Alembic migrations, PyJWT web sessions, `google-auth` ID Token verification.
- **Database:** PostgreSQL 16 (`docker-compose.yml`), storing persistent data locally inside `./docker-data/postgres` on Drive `E:`.
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide React icons, Recharts analytics visualizations, `@react-oauth/google`, served behind Nginx with `/api` and `/auth` reverse proxying.
- **Security:**
  - Google OAuth 2.0 ID token verification on the backend.
  - Strict fail-closed `ALLOWED_DOMAINS` and `ALLOWED_EMAILS` access control.
  - Cryptographically secure `lab_sk_` API keys (`secrets.token_urlsafe(32)`).
  - Zero plaintext key storage — PostgreSQL stores only the SHA-256 hash (`key_hash`) and masked prefix (`lab_sk_...xxxx`). Raw keys are shown **once** on creation/approval.
  - Non-blocking `BackgroundTasks` request logging and `last_used_at` tracking via reusable `ApiKeyTrackingMiddleware` + `verify_api_key` FastAPI dependency.

---

## Directory Structure

```text
E:\LAB TW\API management\
├── .env.example                 # Environment configuration template
├── docker-compose.yml           # PostgreSQL + FastAPI Backend + Nginx Frontend
├── docker-data/
│   └── postgres/                # Persistent PostgreSQL volume stored on E: drive
├── backend/
│   ├── Dockerfile
│   ├── entrypoint.sh            # Runs Alembic migrations then starts Uvicorn
│   ├── requirements.txt
│   ├── alembic/                 # Async PostgreSQL migrations
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, tracking middleware, routers
│   │   ├── config.py            # Environment settings
│   │   ├── database.py          # Async SQLAlchemy engine & session factory
│   │   ├── models.py            # users, api_key_requests, api_keys, api_usage_logs
│   │   ├── schemas.py           # Pydantic v2 request/response schemas
│   │   ├── security.py          # SHA-256 key generation, JWT, Google token verification
│   │   ├── dependencies.py      # JWT auth, RBAC guards, verify_api_key dependency
│   │   ├── middleware.py        # Non-blocking BackgroundTasks API usage logger
│   │   └── routers/             # auth, users, keys, requests, logs, analytics, lab
│   └── tests/
│       └── test_api.py          # End-to-end async integration test suite
└── frontend/
    ├── Dockerfile               # Multi-stage Vite build + Nginx server
    ├── nginx.conf               # SPA routing + reverse proxy to backend:8000
    └── src/
        ├── context/AuthContext.tsx
        ├── lib/api.ts
        ├── components/          # Layout, Modal, SecretKeyModal, Badges
        └── pages/               # Login, Dashboard, ApiKeys, Requests, UsageLogs, Users
```

---

## Role-Based Access Control (RBAC)

| Capability | Admin | Manager | Member |
|---|:---:|:---:|:---:|
| Submit API key requests | Yes | Yes | Yes |
| View own API keys & own usage logs | Yes | Yes | Yes |
| View all lab API keys & all usage logs | Yes | Yes | No |
| Approve / reject pending key requests | Yes | Yes | No |
| Toggle key Active/Disabled, reassign `managed_by`, revoke key | Yes | Yes | No |
| Create API keys directly without a request | Yes | No | No |
| Promote/demote user roles & deactivate accounts | Yes | No | No |

> **First-Admin Bootstrap:** Either set `INITIAL_ADMIN_EMAIL` in `.env`, or leave it blank to automatically promote the very first registered user to `admin`.

---

## Step 1: Obtain a Google OAuth 2.0 Client ID

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project for your lab.
2. Navigate to **APIs & Services → OAuth consent screen**:
   - Choose **Internal** (if your lab uses Google Workspace) or **External** (add lab emails as test users during testing).
   - Fill in App Name (e.g., `LabKey Console`) and support email, then save.
3. Navigate to **APIs & Services → Credentials → + Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Name: `LabKey Console Web`.
   - **Authorized JavaScript origins:**
     - `http://localhost:3000` (Docker Compose default)
     - `http://localhost:5173` (Vite local dev server)
     - Add your on-premise lab URL when deploying (e.g., `https://apikeys.lab.internal`)
   - **Authorized redirect URIs:**
     - `http://localhost:3000`
     - `http://localhost:5173`
4. Click **Create** and copy the generated **Client ID** (`*.apps.googleusercontent.com`).

---

## Step 2: Configure `.env`

Copy `.env.example` to `.env` in `E:\LAB TW\API management\`:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and fill in your values:

```env
POSTGRES_USER=lab_admin
POSTGRES_PASSWORD=your_strong_postgres_password
POSTGRES_DB=lab_api_keys
POSTGRES_DATA_DIR=./docker-data/postgres

# Generate a strong secret in PowerShell:
# -join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
JWT_SECRET=paste_64_hex_chars_here

GOOGLE_CLIENT_ID=1234567890-abcdefg.apps.googleusercontent.com
ALLOWED_DOMAINS=your-lab-domain.edu
ALLOWED_EMAILS=external.collaborator@partner.org
INITIAL_ADMIN_EMAIL=lead@your-lab-domain.edu
```

---

## Step 3: Keep Docker Data on Drive `E:` (Windows)

All project files, local virtual environments (`backend/.venv`), `frontend/node_modules`, and PostgreSQL database files (`./docker-data/postgres`) are already configured inside Drive `E:`.

To ensure Docker Desktop images and container layers also stay on Drive `E:` instead of Drive `C:`:
1. Open **Docker Desktop → Settings → Resources → Advanced**.
2. Set **Disk image location** to a folder on Drive `E:` (for example, `E:\DockerData`).
3. Click **Apply & restart**.

---

## Step 4: Run with Docker Compose

From `E:\LAB TW\API management`:

```powershell
docker compose up --build -d
```

Check container status:

```powershell
docker compose ps
docker compose logs -f backend
```

Access the services:
- **Web Console (Frontend):** http://localhost:3000
- **Backend API & Swagger Docs:** http://localhost:8000/api/docs
- **Health Check:** http://localhost:8000/health

To stop the stack without losing PostgreSQL data (persisted in `E:\LAB TW\API management\docker-data\postgres`):

```powershell
docker compose down
```

---

## Local Development & Verification (Without Real Server / Pre-OAuth Preview)

### Run Backend Tests
All Python dependencies are installed inside `E:\LAB TW\API management\backend\.venv`:

```powershell
cd "E:\LAB TW\API management\backend"
.\.venv\Scripts\pytest.exe -v
```

### Run Local Dev Servers Manually
If you want to preview the UI locally before configuring Google OAuth credentials, temporarily set `DEV_AUTH_ENABLED=true` in `.env` (keep `false` in production!):

```powershell
# Terminal 1 — Backend (requires PostgreSQL or SQLite URL in .env)
cd "E:\LAB TW\API management\backend"
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000

# Terminal 2 — Frontend
cd "E:\LAB TW\API management\frontend"
npm run dev
```

---

## Protecting Internal Lab Endpoints with API Keys

Every internal lab service or route can enforce `X-API-Key` validation and automatic non-blocking usage logging by adding `Depends(verify_api_key)`:

```python
from fastapi import APIRouter, Depends
from app.dependencies import verify_api_key
from app.models import ApiKey

router = APIRouter(prefix="/api/v1/lab")

@router.get("/my-internal-model")
async def run_internal_model(api_key: ApiKey = Depends(verify_api_key)):
    return {"owner": api_key.owner.email, "key": api_key.name}
```

Test any generated key from the built-in **Usage Logs & API Tester** page or via `curl`:

```bash
curl -H "X-API-Key: lab_sk_your_generated_secret_key" http://localhost:3000/api/v1/lab/test
```
