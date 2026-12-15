from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import settings
from app.database import Base, get_db
from app.main import create_app
from app.models import ApiKey, ApiUsageLog, SecurityAuditLog
from app.ratelimit import rate_limiter
from app.security import hash_api_key

TEST_PIN = "246810"


@pytest_asyncio.fixture
async def test_ctx():
    rate_limiter.reset()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(
        bind=engine, class_=AsyncSession, expire_on_commit=False, autoflush=False
    )

    app = create_app()
    app.state.session_factory = session_factory

    async def override_get_db():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    orig_domains = settings.allowed_domains
    orig_emails = settings.allowed_emails
    orig_admin = settings.initial_admin_email
    orig_client_id = settings.google_client_id
    settings.allowed_domains = "lab.edu"
    settings.allowed_emails = "guest@partner.org"
    settings.initial_admin_email = ""
    settings.google_client_id = "test-google-client-id"

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client, session_factory, app

    settings.allowed_domains = orig_domains
    settings.allowed_emails = orig_emails
    settings.initial_admin_email = orig_admin
    settings.google_client_id = orig_client_id
    await engine.dispose()


async def _mock_google_login(client: AsyncClient, sub: str, email: str, name: str):
    mock_payload = {
        "iss": "https://accounts.google.com",
        "sub": sub,
        "email": email,
        "email_verified": True,
        "name": name,
        "picture": f"https://example.com/{sub}.png",
    }
    with patch("app.routers.auth.verify_google_id_token", new=AsyncMock(return_value=mock_payload)):
        return await client.post("/auth/google", json={"credential": "mock-google-id-token-12345"})


async def _setup_pin(client: AsyncClient, headers: dict, pin: str = TEST_PIN):
    res = await client.post("/api/v1/security/pin", json={"new_pin": pin}, headers=headers)
    assert res.status_code == 200


@pytest.mark.asyncio
async def test_full_lab_api_key_lifecycle(test_ctx):
    client, session_factory, _ = test_ctx

    health_res = await client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "healthy"

    # Unauthorized domain rejected
    assert (await _mock_google_login(client, "g-denied", "outsider@gmail.com", "Outsider")).status_code == 403

    # First authorized user -> auto-promoted admin
    admin_res = await _mock_google_login(client, "g-admin", "alice@lab.edu", "Dr. Alice")
    assert admin_res.status_code == 200
    assert admin_res.json()["user"]["role"] == "admin"
    admin_headers = {"Authorization": f"Bearer {admin_res.json()['access_token']}"}
    admin_id = admin_res.json()["user"]["id"]
    await _setup_pin(client, admin_headers)

    # Member & whitelisted external manager
    member_res = await _mock_google_login(client, "g-member", "bob@lab.edu", "Bob Researcher")
    assert member_res.json()["user"]["role"] == "member"
    member_headers = {"Authorization": f"Bearer {member_res.json()['access_token']}"}
    member_id = member_res.json()["user"]["id"]

    mgr_res = await _mock_google_login(client, "g-mgr", "guest@partner.org", "Carol Manager")
    mgr_id = mgr_res.json()["user"]["id"]

    assert (await client.patch(f"/api/v1/users/{mgr_id}", json={"role": "manager"}, headers=member_headers)).status_code == 403
    assert (await client.post("/api/v1/keys", json={"name": "Hack", "owner_id": member_id}, headers=member_headers)).status_code == 403

    promote_res = await client.patch(f"/api/v1/users/{mgr_id}", json={"role": "manager"}, headers=admin_headers)
    assert promote_res.status_code == 200
    mgr_headers = {"Authorization": f"Bearer {mgr_res.json()['access_token']}"}
    await _setup_pin(client, mgr_headers)

    # Cannot demote last active admin
    assert (await client.patch(f"/api/v1/users/{admin_id}", json={"role": "member"}, headers=admin_headers)).status_code == 400

    # Admin creates API key directly with Approval PIN
    create_key_res = await client.post(
        "/api/v1/keys",
        json={
            "name": "GPU Cluster Inference",
            "owner_id": member_id,
            "managed_by": mgr_id,
            "expires_in_days": 30,
            "budget_limit_usd": 20.0,
            "approval_pin": TEST_PIN,
        },
        headers=admin_headers,
    )
    assert create_key_res.status_code == 201
    raw_key = create_key_res.json()["raw_key"]
    key_id = create_key_res.json()["api_key"]["id"]
    assert raw_key.startswith("lab_sk_")
    assert create_key_res.json()["api_key"]["key_prefix"] == f"lab_sk_...{raw_key[-4:]}"
    assert "key_hash" not in create_key_res.json()["api_key"]

    async with session_factory() as session:
        db_key = (await session.execute(select(ApiKey).where(ApiKey.key_hash == hash_api_key(raw_key)))).scalar_one()
        assert db_key.key_hash == hash_api_key(raw_key)

    # Member submits two requests -> Manager approves one ($15 <= $50 manager cap) and rejects one
    req1 = await client.post(
        "/api/v1/requests",
        json={
            "project_name": "Vision Benchmark Pipeline",
            "purpose": "Automated evaluation runs on internal dataset server",
            "requested_expiry_days": 60,
            "requested_budget_usd": 15.0,
        },
        headers=member_headers,
    )
    assert req1.status_code == 201
    req1_id = req1.json()["id"]

    req2 = await client.post(
        "/api/v1/requests",
        json={
            "project_name": "Legacy Scraper",
            "purpose": "Old script migration",
            "requested_expiry_days": 365,
            "requested_budget_usd": 10.0,
        },
        headers=member_headers,
    )
    req2_id = req2.json()["id"]

    assert (await client.post(f"/api/v1/requests/{req1_id}/approve", json={}, headers=member_headers)).status_code == 403

    approve_res = await client.post(
        f"/api/v1/requests/{req1_id}/approve",
        json={"review_note": "Approved for Q4 benchmark", "approval_pin": TEST_PIN},
        headers=mgr_headers,
    )
    assert approve_res.status_code == 200
    approved_raw_key = approve_res.json()["raw_key"]
    assert approved_raw_key.startswith("lab_sk_")

    assert (await client.post(f"/api/v1/requests/{req1_id}/approve", json={"approval_pin": TEST_PIN}, headers=mgr_headers)).status_code == 409

    reject_res = await client.post(
        f"/api/v1/requests/{req2_id}/reject",
        json={"review_note": "Use the v2 dataset API instead"},
        headers=mgr_headers,
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["status"] == "rejected"

    # Protected endpoints & background tracking middleware
    assert (await client.get("/api/v1/lab/test")).status_code == 401
    assert (await client.get("/api/v1/lab/test", headers={"X-API-Key": "lab_sk_invalid"})).status_code == 401

    lab_get = await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})
    assert lab_get.status_code == 200
    lab_post = await client.post("/api/v1/lab/echo", json={"experiment": "exp-42"}, headers={"X-API-Key": approved_raw_key})
    assert lab_post.status_code == 200

    logs_res = await client.get("/api/v1/logs", headers=admin_headers)
    assert logs_res.json()["total"] == 2

    # Disable, reassign, expire, revoke
    assert (await client.patch(f"/api/v1/keys/{key_id}", json={"is_active": False}, headers=mgr_headers)).status_code == 200
    assert (await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})).status_code == 403
    assert (await client.patch(f"/api/v1/keys/{key_id}", json={"managed_by": member_id}, headers=mgr_headers)).status_code == 400
    assert (await client.patch(f"/api/v1/keys/{key_id}", json={"managed_by": admin_id}, headers=mgr_headers)).status_code == 200

    past_time = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    await client.patch(f"/api/v1/keys/{key_id}", json={"is_active": True, "expires_at": past_time}, headers=mgr_headers)
    assert (await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})).status_code == 403

    analytics_res = await client.get("/api/v1/analytics/overview?days=7", headers=admin_headers)
    assert analytics_res.status_code == 200
    assert analytics_res.json()["kpis"]["total_requests_today"] == 4

    assert (await client.delete(f"/api/v1/keys/{key_id}", headers=mgr_headers)).status_code == 204
    assert (await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})).status_code == 401


@pytest.mark.asyncio
async def test_mode_a_ai_gateway_token_metering_budget_cutoff_rate_limit_and_ssrf(test_ctx):
    client, _, app = test_ctx
    captured: list[dict] = []

    def mock_ai_provider(req: httpx.Request) -> httpx.Response:
        captured.append(
            {
                "method": req.method,
                "url": str(req.url),
                "headers": dict(req.headers),
                "body": req.content.decode("utf-8") if req.content else "",
            }
        )
        # Simulated OpenAI GPT-4o response: 10k prompt ($0.025) + 5k output ($0.05) = $0.075
        return httpx.Response(
            200,
            json={
                "id": "chatcmpl-test",
                "model": "gpt-4o",
                "choices": [{"message": {"role": "assistant", "content": "Hello lab!"}}],
                "usage": {"prompt_tokens": 10000, "completion_tokens": 5000, "total_tokens": 15000},
            },
        )

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(mock_ai_provider))
    app.state.gateway_http_client = mock_http

    try:
        admin_res = await _mock_google_login(client, "g-a-admin", "a-admin@lab.edu", "Boss Admin")
        admin_headers = {"Authorization": f"Bearer {admin_res.json()['access_token']}"}
        member_res = await _mock_google_login(client, "g-a-mem", "a-member@lab.edu", "Student A")
        member_headers = {"Authorization": f"Bearer {member_res.json()['access_token']}"}
        member_id = member_res.json()["user"]["id"]
        await _setup_pin(client, admin_headers)

        # Layer 6: SSRF protection blocks cloud metadata IP
        ssrf_res = await client.post(
            "/api/v1/services",
            json={
                "name": "Evil Metadata",
                "slug": "evil-meta",
                "category": "general",
                "endpoint_prefix": "/api/v1/gateway/evil-meta",
                "upstream_url": "http://169.254.169.254/latest/meta-data",
            },
            headers=admin_headers,
        )
        assert ssrf_res.status_code == 400
        assert "SSRF" in ssrf_res.json()["detail"]

        # Admin registers OpenAI service with encrypted Master Key (requires PIN)
        openai_svc = await client.post(
            "/api/v1/services",
            json={
                "name": "OpenAI ChatGPT",
                "slug": "openai",
                "category": "compute",
                "provider_type": "openai",
                "endpoint_prefix": "/api/v1/gateway/openai",
                "upstream_url": "https://api.openai.com",
                "upstream_auth_header": "Authorization",
                "upstream_auth_prefix": "Bearer ",
                "upstream_auth_secret": "sk-live-master-openai-secret",
                "approval_pin": TEST_PIN,
            },
            headers=admin_headers,
        )
        assert openai_svc.status_code == 201
        openai_id = openai_svc.json()["id"]
        assert "sk-live-master-openai-secret" not in json.dumps(openai_svc.json())

        # Member sees gateway_path but NEVER sees upstream_url
        mem_svcs = await client.get("/api/v1/services", headers=member_headers)
        assert mem_svcs.json()[0]["upstream_url"] is None

        # Admin mints a key with $0.50 cap and 3 RPM limit (we'll trigger $0.075/call or tiny $0.05 cap)
        # Note min schema budget is $0.50 -> let's test with $0.50 budget and 7 calls? Wait: 100k tokens = $0.75!
        # Let's issue a $0.50 key with 10 RPM and verify cost metering + budget cutoff!
        key_res = await client.post(
            "/api/v1/keys",
            json={
                "name": "Student GPT Key",
                "owner_id": member_id,
                "service_ids": [openai_id],
                "budget_limit_usd": 0.5,
                "rate_limit_rpm": 2,
                "approval_pin": TEST_PIN,
            },
            headers=admin_headers,
        )
        assert key_res.status_code == 201
        raw_key = key_res.json()["raw_key"]
        key_id = key_res.json()["api_key"]["id"]

        # 1st call -> 200 OK, member X-API-Key stripped, master secret injected, $0.075 metered
        r1 = await client.post(
            "/api/v1/gateway/openai/v1/chat/completions",
            json={"model": "gpt-4o", "messages": [{"role": "user", "content": "Hi"}]},
            headers={"X-API-Key": raw_key},
        )
        assert r1.status_code == 200
        assert "x-api-key" not in captured[-1]["headers"]
        assert captured[-1]["headers"]["authorization"] == "Bearer sk-live-master-openai-secret"
        assert float(r1.headers["x-lab-cost-usd"]) == pytest.approx(0.075, rel=1e-3)

        # 2nd call using OpenAI/Cursor standard `Authorization: Bearer <lab_sk_...>` header -> 200 OK
        r2 = await client.post(
            "/api/v1/gateway/openai/v1/chat/completions",
            json={"model": "gpt-4o", "messages": [{"role": "user", "content": "Hi 2"}]},
            headers={"Authorization": f"Bearer {raw_key}"},
        )
        assert r2.status_code == 200
        assert captured[-1]["headers"]["authorization"] == "Bearer sk-live-master-openai-secret"

        # 3rd call in same minute -> Layer 4 Rate Limit 429 Too Many Requests!
        r3 = await client.post(
            "/api/v1/gateway/openai/v1/chat/completions",
            json={"model": "gpt-4o", "messages": [{"role": "user", "content": "Burst"}]},
            headers={"X-API-Key": raw_key},
        )
        assert r3.status_code == 429
        assert "retry-after" in r3.headers

        # Verify spent_usd accumulated to $0.15 ($0.075 x 2)
        keys_list = await client.get("/api/v1/keys", headers=admin_headers)
        assert keys_list.json()[0]["spent_usd"] == pytest.approx(0.15, rel=1e-3)

        # Simulate spending reaching the $0.50 cap -> next call blocked with 402 BEFORE hitting OpenAI!
        rate_limiter.reset()
        await client.patch(f"/api/v1/keys/{key_id}", json={"rate_limit_rpm": 50}, headers=admin_headers)
        for _ in range(5):
            await client.post(
                "/api/v1/gateway/openai/v1/chat/completions",
                json={"model": "gpt-4o"},
                headers={"X-API-Key": raw_key},
            )
        calls_before_block = len(captured)
        blocked = await client.post(
            "/api/v1/gateway/openai/v1/chat/completions",
            json={"model": "gpt-4o"},
            headers={"X-API-Key": raw_key},
        )
        assert blocked.status_code == 402
        assert len(captured) == calls_before_block  # Never reached OpenAI!

        # Admin tops up key by +$10 with PIN -> unlocked immediately!
        topup_res = await client.post(
            f"/api/v1/keys/{key_id}/topup",
            json={"add_usd": 10.0, "note": "Approved extra budget", "approval_pin": TEST_PIN},
            headers=admin_headers,
        )
        assert topup_res.status_code == 200
        assert topup_res.json()["budget_limit_usd"] == pytest.approx(10.5, rel=1e-3)

        unlocked = await client.post(
            "/api/v1/gateway/openai/v1/chat/completions",
            json={"model": "gpt-4o"},
            headers={"X-API-Key": raw_key},
        )
        assert unlocked.status_code == 200
    finally:
        await mock_http.aclose()


@pytest.mark.asyncio
async def test_mode_b_openrouter_provisioning_pin_lockout_and_audit_chain(test_ctx):
    client, session_factory, app = test_ctx
    or_calls: list[tuple[str, str, dict | None]] = []

    def mock_openrouter_handler(req: httpx.Request) -> httpx.Response:
        body = json.loads(req.content.decode("utf-8")) if req.content else None
        or_calls.append((req.method, req.url.path, body))
        if req.method == "GET" and req.url.path.endswith("/credits"):
            return httpx.Response(200, json={"data": {"total_credits": 200.0, "total_usage": 42.5}})
        if req.method == "POST" and req.url.path.endswith("/keys"):
            return httpx.Response(
                200,
                json={
                    "key": "sk-or-v1-minted-child-secret-987654",
                    "data": {"hash": "or_hash_abc123", "limit": body.get("limit"), "usage": 0.0},
                },
            )
        if req.method == "GET" and req.url.path.endswith("/keys/or_hash_abc123"):
            return httpx.Response(
                200, json={"data": {"hash": "or_hash_abc123", "usage": 6.75, "limit": 20.0, "disabled": False}}
            )
        if req.method == "PATCH" and req.url.path.endswith("/keys/or_hash_abc123"):
            return httpx.Response(200, json={"data": {"hash": "or_hash_abc123", "limit": body.get("limit")}})
        if req.method == "DELETE" and req.url.path.endswith("/keys/or_hash_abc123"):
            return httpx.Response(200, json={"deleted": True})
        return httpx.Response(404, json={"error": {"message": "Not found"}})

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(mock_openrouter_handler))
    app.state.gateway_http_client = mock_http

    try:
        admin_res = await _mock_google_login(client, "g-b-admin", "boss@lab.edu", "Lab Boss")
        admin_headers = {"Authorization": f"Bearer {admin_res.json()['access_token']}"}
        mgr_res = await _mock_google_login(client, "g-b-mgr", "mgr@lab.edu", "Lab Manager")
        mgr_id = mgr_res.json()["user"]["id"]
        await client.patch(f"/api/v1/users/{mgr_id}", json={"role": "manager"}, headers=admin_headers)
        mgr_headers = {"Authorization": f"Bearer {mgr_res.json()['access_token']}"}

        mem_res = await _mock_google_login(client, "g-b-mem", "stu@lab.edu", "Student B")
        mem_headers = {"Authorization": f"Bearer {mem_res.json()['access_token']}"}

        # Before setting PIN, attempting sensitive policy edit returns 428 Precondition Required
        no_pin_res = await client.patch(
            "/api/v1/security/policy",
            json={"openrouter_provisioning_key": "sk-or-v1-prov-master"},
            headers=admin_headers,
        )
        assert no_pin_res.status_code == 428

        # Setup PINs
        await _setup_pin(client, admin_headers, "998877")
        await _setup_pin(client, mgr_headers, "112233")

        # Save encrypted OpenRouter Provisioning Key + custom budget presets with PIN
        pol_res = await client.patch(
            "/api/v1/security/policy",
            json={
                "openrouter_provisioning_key": "sk-or-v1-prov-master",
                "budget_presets": [5, 15, 30, 60, 100],
                "max_manager_approval_usd": 50.0,
                "approval_pin": "998877",
            },
            headers=admin_headers,
        )
        assert pol_res.status_code == 200
        assert pol_res.json()["has_openrouter_key"] is True
        assert pol_res.json()["budget_presets"] == [5.0, 15.0, 30.0, 60.0, 100.0]

        # Check live OpenRouter credits balance
        cred_res = await client.get("/api/v1/security/openrouter/credits", headers=admin_headers)
        assert cred_res.status_code == 200
        assert cred_res.json()["remaining_usd"] == 157.5

        # Student submits $80 OpenRouter request -> Manager blocked (exceeds $50 manager cap!)
        req = await client.post(
            "/api/v1/requests",
            json={
                "project_name": "Claude + GPT + Nano Banana Study",
                "purpose": "Evaluating multimodal models across OpenRouter",
                "requested_expiry_days": 30,
                "requested_budget_usd": 80.0,
                "budget_reset_period": "monthly",
                "provisioning_mode": "openrouter",
            },
            headers=mem_headers,
        )
        assert req.status_code == 201
        req_id = req.json()["id"]

        mgr_blocked = await client.post(
            f"/api/v1/requests/{req_id}/approve",
            json={"approval_pin": "112233"},
            headers=mgr_headers,
        )
        assert mgr_blocked.status_code == 403

        # Layer 1: Brute-force PIN lockout after 5 failed attempts on Manager!
        for attempt in range(4):
            bad = await client.post(
                f"/api/v1/requests/{req_id}/approve",
                json={"budget_limit_usd": 20.0, "approval_pin": "000000"},
                headers=mgr_headers,
            )
            assert bad.status_code == 403
        locked = await client.post(
            f"/api/v1/requests/{req_id}/approve",
            json={"budget_limit_usd": 20.0, "approval_pin": "000000"},
            headers=mgr_headers,
        )
        assert locked.status_code == 423

        # Boss (Admin) adjusts budget to $20 and approves with PIN -> mints real OpenRouter key!
        approved = await client.post(
            f"/api/v1/requests/{req_id}/approve",
            json={"budget_limit_usd": 20.0, "approval_pin": "998877"},
            headers=admin_headers,
        )
        assert approved.status_code == 200
        assert approved.json()["raw_key"] == "sk-or-v1-minted-child-secret-987654"
        or_key_id = approved.json()["api_key"]["id"]
        assert approved.json()["api_key"]["provisioning_mode"] == "openrouter"
        assert approved.json()["api_key"]["budget_limit_usd"] == 20.0

        # Sync live usage from OpenRouter -> updates spent_usd to $6.75
        sync_res = await client.post(f"/api/v1/keys/{or_key_id}/sync", headers=admin_headers)
        assert sync_res.status_code == 200
        assert sync_res.json()["spent_usd"] == 6.75

        # Top up OpenRouter key by +$15 -> PATCHes OpenRouter to $35.0
        topup = await client.post(
            f"/api/v1/keys/{or_key_id}/topup",
            json={"add_usd": 15.0, "approval_pin": "998877"},
            headers=admin_headers,
        )
        assert topup.status_code == 200
        assert topup.json()["budget_limit_usd"] == 35.0
        assert ("PATCH", "/api/v1/keys/or_hash_abc123", {"limit": 35.0}) in or_calls

        # Revoke OpenRouter key -> DELETEs directly on OpenRouter!
        assert (await client.delete(f"/api/v1/keys/{or_key_id}", headers=admin_headers)).status_code == 204
        assert any(m == "DELETE" and p.endswith("/keys/or_hash_abc123") for m, p, _ in or_calls)

        # Layer 2: Verify SHA-256 Tamper-Evident Security Audit Chain!
        verify_ok = await client.get("/api/v1/security/audit/verify", headers=admin_headers)
        assert verify_ok.status_code == 200
        assert verify_ok.json()["intact"] is True
        assert verify_ok.json()["total_records"] >= 8

        # Tamper directly with an audit record in DB -> hash verification MUST detect it!
        async with session_factory() as session:
            first_log = (await session.execute(select(SecurityAuditLog).order_by(SecurityAuditLog.id.asc()).limit(1))).scalar_one()
            await session.execute(
                update(SecurityAuditLog).where(SecurityAuditLog.id == first_log.id).values(action="TAMPERED_ACTION")
            )
            await session.commit()

        verify_fail = await client.get("/api/v1/security/audit/verify", headers=admin_headers)
        assert verify_fail.status_code == 200
        assert verify_fail.json()["intact"] is False
        assert verify_fail.json()["first_corrupted_id"] == 1
    finally:
        await mock_http.aclose()


@pytest.mark.asyncio
async def test_idempotent_default_ai_bootstrap(test_ctx):
    _, session_factory, _ = test_ctx
    from app.audit import get_or_create_policy, parse_budget_presets
    from app.bootstrap import DEFAULT_AI_SERVICES, bootstrap_defaults
    from app.models import ApiService

    async with session_factory() as session:
        first_seeded = await bootstrap_defaults(session)
        assert first_seeded == len(DEFAULT_AI_SERVICES) == 4

        second_seeded = await bootstrap_defaults(session)
        assert second_seeded == 0

        slugs = set((await session.execute(select(ApiService.slug))).scalars().all())
        assert slugs == {
            "openai-chatgpt",
            "anthropic-claude",
            "google-gemini",
            "nano-banana",
        }

        policy = await get_or_create_policy(session)
        assert parse_budget_presets(policy.budget_presets_json) == [1.0, 5.0, 10.0, 20.0, 50.0, 100.0]


@pytest.mark.asyncio
async def test_admin_only_upstream_billing_alerts(test_ctx):
    client, _, app = test_ctx

    admin = (await _mock_google_login(client, "g-ba-admin", "ba-admin@lab.edu", "Admin")).json()
    mgr = (await _mock_google_login(client, "g-ba-mgr", "ba-mgr@lab.edu", "Manager")).json()
    member = (await _mock_google_login(client, "g-ba-mem", "ba-mem@lab.edu", "Member")).json()
    admin_h = {"Authorization": f"Bearer {admin['access_token']}"}
    mgr_h = {"Authorization": f"Bearer {mgr['access_token']}"}
    mem_h = {"Authorization": f"Bearer {member['access_token']}"}

    await client.patch(f"/api/v1/users/{mgr['user']['id']}", json={"role": "manager"}, headers=admin_h)
    await _setup_pin(client, admin_h)

    # Non-admins MUST be denied access to billing alerts (403)
    assert (await client.get("/api/v1/security/billing-alerts", headers=mem_h)).status_code == 403
    assert (await client.get("/api/v1/security/billing-alerts", headers=mgr_h)).status_code == 403
    assert (await client.get("/api/v1/security/billing-alerts", headers=admin_h)).json() == []

    # Create OpenAI service + gateway key
    svc = (
        await client.post(
            "/api/v1/services",
            json={
                "name": "OpenAI — ChatGPT",
                "slug": "openai-chatgpt",
                "category": "llm",
                "provider_type": "openai",
                "endpoint_prefix": "/api/v1/gateway/openai-chatgpt",
                "upstream_url": "https://api.openai.com",
                "upstream_auth_header": "Authorization",
                "upstream_auth_prefix": "Bearer ",
                "upstream_auth_secret": "sk-openai-real-master",
                "approval_pin": TEST_PIN,
            },
            headers=admin_h,
        )
    ).json()

    created = (
        await client.post(
            "/api/v1/keys",
            json={
                "name": "Member GPT Key",
                "owner_id": member["user"]["id"],
                "budget_limit_usd": 10.0,
                "service_ids": [svc["id"]],
                "approval_pin": TEST_PIN,
            },
            headers=admin_h,
        )
    ).json()
    raw_key = created["raw_key"]

    def mock_exhausted_handler(_: httpx.Request) -> httpx.Response:
        return httpx.Response(
            429,
            json={
                "error": {
                    "message": "You exceeded your current quota, please check your plan and billing details.",
                    "type": "insufficient_quota",
                    "code": "insufficient_quota",
                }
            },
        )

    mock_http = httpx.AsyncClient(transport=httpx.MockTransport(mock_exhausted_handler))
    app.state.gateway_http_client = mock_http
    try:
        r1 = await client.post(
            "/api/v1/gateway/openai-chatgpt/v1/chat/completions",
            headers={"Authorization": f"Bearer {raw_key}"},
            json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": "hi"}]},
        )
        assert r1.status_code == 429

        # Admin sees the red billing alert with OpenAI Billing Portal URL
        alerts = (await client.get("/api/v1/security/billing-alerts", headers=admin_h)).json()
        assert len(alerts) == 1
        assert alerts[0]["service_slug"] == "openai-chatgpt"
        assert alerts[0]["upstream_status"] == 429
        assert alerts[0]["occurrences"] == 1
        assert "platform.openai.com" in alerts[0]["billing_url"]

        # Manager cannot acknowledge either
        assert (
            await client.post("/api/v1/security/billing-alerts/openai-chatgpt/acknowledge", headers=mgr_h)
        ).status_code == 403

        # Admin acknowledges -> alert cleared
        ack = await client.post(
            "/api/v1/security/billing-alerts/openai-chatgpt/acknowledge", headers=admin_h
        )
        assert ack.status_code == 200
        assert (await client.get("/api/v1/security/billing-alerts", headers=admin_h)).json() == []

        # New exhaustion after acknowledgement -> alert re-appears automatically
        await client.post(
            "/api/v1/gateway/openai-chatgpt/v1/chat/completions",
            headers={"Authorization": f"Bearer {raw_key}"},
            json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": "hi again"}]},
        )
        alerts2 = (await client.get("/api/v1/security/billing-alerts", headers=admin_h)).json()
        assert len(alerts2) == 1
        assert alerts2[0]["occurrences"] == 1
    finally:
        await mock_http.aclose()
