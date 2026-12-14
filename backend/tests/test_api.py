from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config import settings
from app.database import Base, get_db
from app.main import create_app
from app.models import ApiKey, ApiUsageLog
from app.security import hash_api_key


@pytest_asyncio.fixture
async def test_ctx():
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

    # Configure lab security whitelist for test suite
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
        yield client, session_factory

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


@pytest.mark.asyncio
async def test_full_lab_api_key_lifecycle(test_ctx):
    client, session_factory = test_ctx

    # 0. Health check
    health_res = await client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "healthy"

    # 1. Unauthorized domain is rejected (403)
    denied = await _mock_google_login(client, "g-denied", "outsider@gmail.com", "Outsider")
    assert denied.status_code == 403

    # 2. First authorized user is auto-promoted to admin
    admin_res = await _mock_google_login(client, "g-admin", "alice@lab.edu", "Dr. Alice")
    assert admin_res.status_code == 200
    admin_data = admin_res.json()
    assert admin_data["user"]["role"] == "admin"
    admin_headers = {"Authorization": f"Bearer {admin_data['access_token']}"}
    admin_id = admin_data["user"]["id"]

    # 3. Second user (domain match) registers as member
    member_res = await _mock_google_login(client, "g-member", "bob@lab.edu", "Bob Researcher")
    assert member_res.status_code == 200
    member_data = member_res.json()
    assert member_data["user"]["role"] == "member"
    member_headers = {"Authorization": f"Bearer {member_data['access_token']}"}
    member_id = member_data["user"]["id"]

    # 4. Whitelisted external collaborator email is allowed as member, then promoted to manager
    mgr_res = await _mock_google_login(client, "g-mgr", "guest@partner.org", "Carol Manager")
    assert mgr_res.status_code == 200
    mgr_id = mgr_res.json()["user"]["id"]

    # Member cannot promote users or create keys directly
    assert (await client.patch(f"/api/v1/users/{mgr_id}", json={"role": "manager"}, headers=member_headers)).status_code == 403
    assert (await client.post("/api/v1/keys", json={"name": "Hack Key", "owner_id": member_id}, headers=member_headers)).status_code == 403

    # Admin promotes Carol to manager
    promote_res = await client.patch(
        f"/api/v1/users/{mgr_id}", json={"role": "manager"}, headers=admin_headers
    )
    assert promote_res.status_code == 200
    assert promote_res.json()["role"] == "manager"

    # Re-login Carol so JWT reflects manager role (DB lookup also checks live role!)
    mgr_headers = {"Authorization": f"Bearer {mgr_res.json()['access_token']}"}

    # Admin cannot demote the last active admin
    last_admin_res = await client.patch(
        f"/api/v1/users/{admin_id}", json={"role": "member"}, headers=admin_headers
    )
    assert last_admin_res.status_code == 400

    # 5. Admin creates an API key for Bob directly -> raw key returned ONCE, only SHA-256 stored
    create_key_res = await client.post(
        "/api/v1/keys",
        json={
            "name": "GPU Cluster Inference",
            "owner_id": member_id,
            "managed_by": mgr_id,
            "expires_in_days": 30,
        },
        headers=admin_headers,
    )
    assert create_key_res.status_code == 201
    created_payload = create_key_res.json()
    raw_key = created_payload["raw_key"]
    key_id = created_payload["api_key"]["id"]
    assert raw_key.startswith("lab_sk_")
    assert created_payload["api_key"]["key_prefix"] == f"lab_sk_...{raw_key[-4:]}"
    assert "key_hash" not in created_payload["api_key"]

    # Verify DB stores SHA-256 hash, never plaintext
    async with session_factory() as session:
        db_key = (await session.execute(select(ApiKey).where(ApiKey.id == created_payload["api_key"]["id"] if False else ApiKey.key_hash == hash_api_key(raw_key)))).scalar_one()
        assert db_key.key_hash == hash_api_key(raw_key)
        assert raw_key not in db_key.key_prefix

    # 6. Member submits two API key requests -> Manager approves one and rejects one
    req1 = await client.post(
        "/api/v1/requests",
        json={
            "project_name": "Vision Benchmark Pipeline",
            "purpose": "Automated evaluation runs on internal dataset server",
            "requested_expiry_days": 60,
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
        },
        headers=member_headers,
    )
    assert req2.status_code == 201
    req2_id = req2.json()["id"]

    # Member cannot approve their own request
    assert (await client.post(f"/api/v1/requests/{req1_id}/approve", json={}, headers=member_headers)).status_code == 403

    # Manager approves req1 -> auto-generates key & returns raw_key once
    approve_res = await client.post(
        f"/api/v1/requests/{req1_id}/approve",
        json={"review_note": "Approved for Q4 benchmark"},
        headers=mgr_headers,
    )
    assert approve_res.status_code == 200
    approved_body = approve_res.json()
    assert approved_body["request"]["status"] == "approved"
    assert approved_body["raw_key"].startswith("lab_sk_")
    approved_raw_key = approved_body["raw_key"]

    # Re-approving returns 409 Conflict
    assert (await client.post(f"/api/v1/requests/{req1_id}/approve", json={}, headers=mgr_headers)).status_code == 409

    # Manager rejects req2
    reject_res = await client.post(
        f"/api/v1/requests/{req2_id}/reject",
        json={"review_note": "Use the v2 dataset API instead"},
        headers=mgr_headers,
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["status"] == "rejected"

    # 7. Test Protected Lab Endpoints & Async Background Tracking Middleware
    # Missing / invalid key -> 401
    assert (await client.get("/api/v1/lab/test")).status_code == 401
    assert (await client.get("/api/v1/lab/test", headers={"X-API-Key": "lab_sk_invalid"})).status_code == 401

    # Valid key -> 200
    lab_get = await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})
    assert lab_get.status_code == 200
    assert lab_get.json()["status"] == "ok"
    assert lab_get.json()["api_key"]["name"] == "GPU Cluster Inference"

    lab_post = await client.post(
        "/api/v1/lab/echo",
        json={"experiment": "exp-42"},
        headers={"X-API-Key": approved_raw_key},
    )
    assert lab_post.status_code == 200
    assert lab_post.json()["echo"]["experiment"] == "exp-42"

    # Verify usage logs and last_used_at were recorded by background tasks
    logs_res = await client.get("/api/v1/logs", headers=admin_headers)
    assert logs_res.status_code == 200
    assert logs_res.json()["total"] == 2

    # Member sees their own keys & logs
    member_keys = await client.get("/api/v1/keys", headers=member_headers)
    assert member_keys.status_code == 200
    assert len(member_keys.json()) == 2
    assert all(k["last_used_at"] is not None for k in member_keys.json())

    # 8. Disable key & test rejection + audit log
    disable_res = await client.patch(
        f"/api/v1/keys/{key_id}", json={"is_active": False}, headers=mgr_headers
    )
    assert disable_res.status_code == 200
    assert disable_res.json()["is_active"] is False

    disabled_test = await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})
    assert disabled_test.status_code == 403

    # Reassigning managed_by to a member fails (400), to admin succeeds (200)
    assert (
        await client.patch(f"/api/v1/keys/{key_id}", json={"managed_by": member_id}, headers=mgr_headers)
    ).status_code == 400
    reassign_res = await client.patch(
        f"/api/v1/keys/{key_id}", json={"managed_by": admin_id}, headers=mgr_headers
    )
    assert reassign_res.status_code == 200
    assert reassign_res.json()["managed_by"] == admin_id

    # Expire key and verify 403 even when active
    past_time = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    await client.patch(
        f"/api/v1/keys/{key_id}",
        json={"is_active": True, "expires_at": past_time},
        headers=mgr_headers,
    )
    expired_test = await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})
    assert expired_test.status_code == 403

    # 9. Analytics Overview
    analytics_res = await client.get("/api/v1/analytics/overview?days=7", headers=admin_headers)
    assert analytics_res.status_code == 200
    overview = analytics_res.json()
    assert overview["kpis"]["total_keys"] == 2
    assert overview["kpis"]["total_active_keys"] == 1  # one is expired
    assert overview["kpis"]["total_requests_today"] == 4  # 2 ok + 2 failed (403)
    assert len(overview["requests_over_time"]) == 7
    assert len(overview["top_keys"]) == 2
    assert len(overview["top_members"]) == 1

    # 10. Permanent revocation
    del_res = await client.delete(f"/api/v1/keys/{key_id}", headers=mgr_headers)
    assert del_res.status_code == 204
    assert (await client.get("/api/v1/lab/test", headers={"X-API-Key": raw_key})).status_code == 401

    # Double-check cascade cleanup
    async with session_factory() as session:
        remaining_logs = (await session.execute(select(ApiUsageLog))).scalars().all()
        assert len(remaining_logs) == 1


@pytest.mark.asyncio
async def test_api_services_catalog_and_scope_enforcement(test_ctx):
    client, _ = test_ctx

    admin_res = await _mock_google_login(client, "g-svc-admin", "lead@lab.edu", "Lab Lead")
    admin_headers = {"Authorization": f"Bearer {admin_res.json()['access_token']}"}
    member_res = await _mock_google_login(client, "g-svc-mem", "dev@lab.edu", "Lab Dev")
    member_headers = {"Authorization": f"Bearer {member_res.json()['access_token']}"}
    member_id = member_res.json()["user"]["id"]

    # Admin creates two lab API services (GPU 1 & Edge Device); member cannot create (403)
    assert (
        await client.post(
            "/api/v1/services",
            json={"name": "Rogue", "slug": "rogue", "category": "general", "endpoint_prefix": "/x"},
            headers=member_headers,
        )
    ).status_code == 403

    gpu_res = await client.post(
        "/api/v1/services",
        json={
            "name": "GPU Server 1 — Inference",
            "slug": "gpu-1",
            "category": "compute",
            "endpoint_prefix": "/api/v1/lab/services/gpu-1",
            "description": "A100 node #1",
        },
        headers=admin_headers,
    )
    assert gpu_res.status_code == 201
    gpu_id = gpu_res.json()["id"]

    edge_res = await client.post(
        "/api/v1/services",
        json={
            "name": "Edge Device Gateway",
            "slug": "edge-device",
            "category": "edge",
            "endpoint_prefix": "/api/v1/lab/services/edge-device",
            "description": "Jetson Orin fleet",
        },
        headers=admin_headers,
    )
    assert edge_res.status_code == 201
    edge_id = edge_res.json()["id"]

    # Member requests key scoped to GPU 1 + Edge, Admin approves ONLY GPU 1
    req = await client.post(
        "/api/v1/requests",
        json={
            "project_name": "GPU Inference Job",
            "purpose": "Need access to GPU 1 inference endpoint",
            "requested_expiry_days": 30,
            "service_ids": [gpu_id, edge_id],
        },
        headers=member_headers,
    )
    assert req.status_code == 201
    assert len(req.json()["services"]) == 2

    approved = await client.post(
        f"/api/v1/requests/{req.json()['id']}/approve",
        json={"service_ids": [gpu_id]},
        headers=admin_headers,
    )
    assert approved.status_code == 200
    scoped_raw_key = approved.json()["raw_key"]
    scoped_key_id = approved.json()["api_key"]["id"]
    assert [s["slug"] for s in approved.json()["api_key"]["services"]] == ["gpu-1"]

    # Calling GPU 1 succeeds (200), calling Edge Device is blocked (403)!
    ok_gpu = await client.get(
        "/api/v1/lab/services/gpu-1/test", headers={"X-API-Key": scoped_raw_key}
    )
    assert ok_gpu.status_code == 200
    assert ok_gpu.json()["service"]["slug"] == "gpu-1"

    denied_edge = await client.get(
        "/api/v1/lab/services/edge-device/test", headers={"X-API-Key": scoped_raw_key}
    )
    assert denied_edge.status_code == 403

    # Central hardware verify endpoint also enforces scope
    verify_ok = await client.post(
        "/api/v1/lab/verify",
        json={"service": "gpu-1"},
        headers={"X-API-Key": scoped_raw_key},
    )
    assert verify_ok.status_code == 200
    assert verify_ok.json()["authorized"] is True

    verify_denied = await client.post(
        "/api/v1/lab/verify",
        json={"service": "edge-device"},
        headers={"X-API-Key": scoped_raw_key},
    )
    assert verify_denied.status_code == 403

    # Admin updates key scopes live to include Edge Device -> now succeeds (200)
    patch_res = await client.patch(
        f"/api/v1/keys/{scoped_key_id}",
        json={"service_ids": [gpu_id, edge_id]},
        headers=admin_headers,
    )
    assert patch_res.status_code == 200
    assert len(patch_res.json()["services"]) == 2

    ok_edge = await client.get(
        "/api/v1/lab/services/edge-device/test", headers={"X-API-Key": scoped_raw_key}
    )
    assert ok_edge.status_code == 200

    # Admin creates key directly with scopes
    direct_res = await client.post(
        "/api/v1/keys",
        json={"name": "Edge Node Direct", "owner_id": member_id, "service_ids": [edge_id]},
        headers=admin_headers,
    )
    assert direct_res.status_code == 201
    assert [s["slug"] for s in direct_res.json()["api_key"]["services"]] == ["edge-device"]
