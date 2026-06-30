"""
Grid AI iteration 4 backend tests — JWT auth + workspaces.
"""
import os
import time
import uuid
import pytest
import requests
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
load_dotenv(Path(__file__).resolve().parents[2] / "frontend" / ".env", override=False)
BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
assert BASE_URL, "EXPO_PUBLIC_BACKEND_URL must be set"

CARD_B64_PATH = "/tmp/card.b64"
RUN_ID = uuid.uuid4().hex[:6]


# ---------------- session-scoped fixtures ----------------
@pytest.fixture(scope="session")
def card_b64():
    with open(CARD_B64_PATH) as f:
        return f.read().strip()


def _api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def manager_a():
    """Sign up workspace A manager (also acts as Aarav)."""
    s = _api()
    email = f"a_{RUN_ID}@example.com"
    r = s.post(f"{BASE_URL}/api/auth/signup",
               json={"email": email, "password": "pass1234",
                     "name": "Aarav A", "workspace_name": "TEST_WS_A"})
    assert r.status_code == 200, r.text
    body = r.json()
    s.headers["Authorization"] = f"Bearer {body['token']}"
    return {"session": s, "email": email, **body}


@pytest.fixture(scope="session")
def manager_b():
    """Sign up workspace B manager (isolation check)."""
    s = _api()
    email = f"b_{RUN_ID}@example.com"
    r = s.post(f"{BASE_URL}/api/auth/signup",
               json={"email": email, "password": "pass1234", "name": "Bina B"})
    assert r.status_code == 200, r.text
    body = r.json()
    s.headers["Authorization"] = f"Bearer {body['token']}"
    return {"session": s, "email": email, **body}


# ============== AUTH ==============
def test_health():
    r = requests.get(f"{BASE_URL}/api/")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_signup_shape(manager_a):
    assert "token" in manager_a
    assert manager_a["user"]["role"] == "manager"
    assert manager_a["user"]["workspace_id"] == manager_a["workspace"]["id"]
    assert manager_a["workspace"]["name"] == "TEST_WS_A"
    assert "_id" not in manager_a["user"]
    assert "password_hash" not in manager_a["user"]


def test_signup_duplicate_400(manager_a):
    r = requests.post(f"{BASE_URL}/api/auth/signup",
                      json={"email": manager_a["email"], "password": "xx",
                            "name": "Dup"})
    assert r.status_code == 400


def test_login_ok_and_wrong_password(manager_a):
    r = requests.post(f"{BASE_URL}/api/auth/login",
                      json={"email": manager_a["email"], "password": "pass1234"})
    assert r.status_code == 200
    body = r.json()
    assert "token" in body and body["user"]["email"] == manager_a["email"]
    assert body["workspace"]["id"] == manager_a["workspace"]["id"]
    r2 = requests.post(f"{BASE_URL}/api/auth/login",
                       json={"email": manager_a["email"], "password": "WRONG"})
    assert r2.status_code == 400


def test_me_requires_bearer(manager_a):
    r = requests.get(f"{BASE_URL}/api/auth/me")
    assert r.status_code == 401
    r2 = manager_a["session"].get(f"{BASE_URL}/api/auth/me")
    assert r2.status_code == 200
    body = r2.json()
    assert body["user"]["id"] == manager_a["user"]["id"]
    assert body["workspace"]["id"] == manager_a["workspace"]["id"]


# ============== INVITE / TEAM ==============
@pytest.fixture(scope="session")
def member_a(manager_a):
    """Member redeemed into workspace A."""
    r = manager_a["session"].post(f"{BASE_URL}/api/auth/invite")
    assert r.status_code == 200, r.text
    code = r.json()["code"]
    assert r.json()["workspace_name"] == "TEST_WS_A"

    s = _api()
    email = f"m_{RUN_ID}@example.com"
    r2 = s.post(f"{BASE_URL}/api/auth/redeem",
                json={"code": code, "email": email, "password": "memberpw",
                      "name": "Mira Member"})
    assert r2.status_code == 200, r2.text
    body = r2.json()
    assert body["user"]["role"] == "member"
    assert body["user"]["workspace_id"] == manager_a["workspace"]["id"]
    s.headers["Authorization"] = f"Bearer {body['token']}"

    # Reusing same code should fail
    r3 = _api().post(f"{BASE_URL}/api/auth/redeem",
                     json={"code": code, "email": f"x_{RUN_ID}@example.com",
                           "password": "x", "name": "X"})
    assert r3.status_code == 400
    return {"session": s, "email": email, **body, "code": code}


def test_member_redeem_and_reuse(member_a):
    assert member_a["user"]["role"] == "member"


def test_team_listing(manager_a, member_a):
    r = manager_a["session"].get(f"{BASE_URL}/api/team")
    assert r.status_code == 200
    body = r.json()
    assert body["is_manager"] is True
    assert body["workspace"]["id"] == manager_a["workspace"]["id"]
    ids = [m["id"] for m in body["members"]]
    assert manager_a["user"]["id"] in ids
    assert member_a["user"]["id"] in ids
    for m in body["members"]:
        assert "contact_count" in m


# ============== SCAN ==============
def test_scan_requires_auth():
    r = requests.post(f"{BASE_URL}/api/scan/business-card",
                      json={"image_base64": "x"})
    assert r.status_code == 401


def test_scan_returns_lead_status_and_lang(manager_a, card_b64):
    r = manager_a["session"].post(f"{BASE_URL}/api/scan/business-card",
                                  json={"image_base64": card_b64}, timeout=120)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["lead_status_suggestion"] in ("hot", "warm", "cold")
    assert "detected_language" in data and isinstance(data["detected_language"], str)


# ============== CONTACTS / WORKSPACE ISOLATION ==============
@pytest.fixture(scope="session")
def contact_a(manager_a):
    payload = {
        "name": "TEST_Srujana A", "title": "Founder", "company": "TEST_CoA",
        "email": f"sru_{RUN_ID}@a.com", "phones": ["+91 98765 12345"],
        "lead_status": "hot",
    }
    r = manager_a["session"].post(f"{BASE_URL}/api/contacts", json=payload)
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["workspace_id"] == manager_a["workspace"]["id"]
    assert c["owner_user_id"] == manager_a["user"]["id"]
    assert c["lead_status"] == "hot"
    assert c.get("public_slug")
    return c


def test_workspace_isolation(manager_a, manager_b, contact_a):
    # B cannot see A's contact in list
    r = manager_b["session"].get(f"{BASE_URL}/api/contacts")
    assert r.status_code == 200
    assert not any(c["id"] == contact_a["id"] for c in r.json())
    # B cannot fetch A's contact
    r2 = manager_b["session"].get(f"{BASE_URL}/api/contacts/{contact_a['id']}")
    assert r2.status_code == 404


def test_filter_lead_status_and_owner(manager_a, contact_a):
    r = manager_a["session"].get(f"{BASE_URL}/api/contacts",
                                 params={"lead_status": "hot"})
    assert r.status_code == 200
    assert any(c["id"] == contact_a["id"] for c in r.json())
    r2 = manager_a["session"].get(f"{BASE_URL}/api/contacts",
                                  params={"owner_user_id": manager_a["user"]["id"]})
    assert any(c["id"] == contact_a["id"] for c in r2.json())


def test_export_csv_columns(manager_a, contact_a):
    r = manager_a["session"].get(f"{BASE_URL}/api/contacts/export.csv", timeout=30)
    assert r.status_code == 200
    assert "text/csv" in r.headers.get("Content-Type", "")
    first = r.text.splitlines()[0]
    for col in ["Lead Status", "Owner", "Name", "Email"]:
        assert col in first
    assert "TEST_Srujana A" in r.text


# ============== DEDUP ==============
def test_match_and_merge(manager_a, contact_a):
    # Match by email + phone
    r = manager_a["session"].post(f"{BASE_URL}/api/contacts/match",
                                  json={"name": "Srujana A",
                                        "email": contact_a["email"],
                                        "phones": contact_a["phones"]},
                                  timeout=60)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["is_match"] is True
    assert body["contact_id"] == contact_a["id"]

    # Unrelated returns false
    r2 = manager_a["session"].post(f"{BASE_URL}/api/contacts/match",
                                   json={"name": "ZZZ Totally Other",
                                         "email": f"zz_{RUN_ID}@nope.com",
                                         "phones": ["+1 555 0000000"]},
                                   timeout=60)
    assert r2.status_code == 200
    assert r2.json()["is_match"] is False

    # Merge — add a new phone, change title
    r3 = manager_a["session"].post(f"{BASE_URL}/api/contacts/merge",
                                   json={"contact_id": contact_a["id"],
                                         "new_data": {"name": "TEST_Srujana A",
                                                      "title": "CEO",
                                                      "phones": ["+91 99999 88888"]},
                                         "accept_changes": True})
    assert r3.status_code == 200, r3.text
    merged = r3.json()
    assert merged["id"] == contact_a["id"]
    assert merged["title"] == "CEO"
    # phones unioned
    assert "+91 98765 12345" in merged["phones"]
    assert "+91 99999 88888" in merged["phones"]


# ============== ATTACHMENTS (video, no image) ==============
def test_video_attachment(manager_a, contact_a):
    r = manager_a["session"].post(
        f"{BASE_URL}/api/contacts/{contact_a['id']}/attachments",
        json={"kind": "video", "label": "TEST_vid",
              "video_url": "https://example.com/v.mp4"})
    assert r.status_code == 200, r.text
    att = r.json()
    assert att["kind"] == "video"
    assert att["video_url"] == "https://example.com/v.mp4"
    aid = att["id"]
    rd = manager_a["session"].delete(
        f"{BASE_URL}/api/contacts/{contact_a['id']}/attachments/{aid}")
    assert rd.status_code == 200


# ============== PUBLIC PROFILE ==============
def test_public_profile_sanitized(contact_a):
    slug = contact_a["public_slug"]
    r = requests.get(f"{BASE_URL}/api/public/contact/{slug}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert "owner_user_id" not in body
    assert "workspace_id" not in body
    assert "notes" not in body
    assert body.get("name") == "TEST_Srujana A"


def test_public_profile_unknown_404():
    r = requests.get(f"{BASE_URL}/api/public/contact/does-not-exist-xyz")
    assert r.status_code == 404


# ============== TRANSLATE (workspace-scoped) ==============
def test_translate_foreign_404(manager_b, contact_a):
    r = manager_b["session"].post(f"{BASE_URL}/api/translate",
                                  json={"contact_id": contact_a["id"],
                                        "target_lang": "Spanish"})
    assert r.status_code == 404


# ============== APPOINTMENTS ==============
def test_appointment_crud(manager_a):
    r = manager_a["session"].post(f"{BASE_URL}/api/appointments",
                                  json={"title": "TEST_Appt",
                                        "start_at": "2026-02-01T10:00:00Z",
                                        "location": "Office"})
    assert r.status_code == 200, r.text
    a = r.json()
    assert a["workspace_id"] == manager_a["workspace"]["id"]
    aid = a["id"]
    r2 = manager_a["session"].get(f"{BASE_URL}/api/appointments")
    assert any(x["id"] == aid for x in r2.json())
    rd = manager_a["session"].delete(f"{BASE_URL}/api/appointments/{aid}")
    assert rd.status_code == 200


def test_voice_parse_appointment_yes(manager_a):
    r = manager_a["session"].post(
        f"{BASE_URL}/api/voice/parse-appointment",
        json={"transcript": "Meet John at the office on Friday at 3pm to discuss the contract"},
        timeout=90)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["has_appointment"] is True
    assert body["appointment"]["source"] == "voice"
    # ensure persisted
    lst = manager_a["session"].get(f"{BASE_URL}/api/appointments").json()
    assert any(x["id"] == body["appointment"]["id"] for x in lst)


def test_voice_parse_appointment_no(manager_a):
    r = manager_a["session"].post(
        f"{BASE_URL}/api/voice/parse-appointment",
        json={"transcript": "just a random note about coffee"}, timeout=90)
    assert r.status_code == 200, r.text
    assert r.json()["has_appointment"] is False


# ============== WEBHOOK CONFIG ==============
def test_webhook_manager_only(manager_a, member_a):
    r_ok = manager_a["session"].patch(f"{BASE_URL}/api/workspace/webhook",
                                      json={"webhook_url": "https://example.com/hook"})
    assert r_ok.status_code == 200
    assert r_ok.json()["webhook_url"] == "https://example.com/hook"
    r_bad = member_a["session"].patch(f"{BASE_URL}/api/workspace/webhook",
                                      json={"webhook_url": "https://x"})
    assert r_bad.status_code == 403


# ============== STATS ==============
def test_stats_fields(manager_a):
    r = manager_a["session"].get(f"{BASE_URL}/api/stats")
    assert r.status_code == 200
    d = r.json()
    for k in ("contacts", "pending_followups", "completed_followups", "campaigns",
              "hot", "warm", "cold", "appointments"):
        assert k in d and isinstance(d[k], int)
    assert d["hot"] >= 1  # contact_a was hot


# ============== FOLLOWUPS / CAMPAIGNS / VOICE NOTES require auth ==============
def test_protected_endpoints_no_token():
    for path, method in [
        ("/api/contacts", "get"), ("/api/followups", "get"),
        ("/api/campaigns", "get"), ("/api/voice-notes", "get"),
        ("/api/appointments", "get"), ("/api/stats", "get"),
        ("/api/team", "get"), ("/api/auth/invite", "post"),
    ]:
        r = requests.request(method, f"{BASE_URL}{path}")
        assert r.status_code == 401, f"{path} should require auth"



# ============== PUSH NOTIFICATIONS (iter5) ==============
def test_register_push_requires_auth():
    """No bearer -> 401, never 5xx."""
    r = requests.post(f"{BASE_URL}/api/register-push",
                      json={"platform": "android", "device_token": "fake-token-abc"})
    assert r.status_code == 401, r.text


def test_register_push_deferred_with_placeholder_key(manager_a):
    """With EMERGENT_PUSH_KEY=placeholder backend must return 201 + deferred, NOT 5xx."""
    r = manager_a["session"].post(
        f"{BASE_URL}/api/register-push",
        json={"platform": "android", "device_token": "TEST_device_token_xyz"})
    assert r.status_code == 201, f"expected 201, got {r.status_code}: {r.text}"
    body = r.json()
    assert body.get("status") == "deferred", body
    assert "reason" in body


def test_register_push_validates_body(manager_a):
    """Missing required fields -> 422 (Pydantic), not 5xx."""
    r = manager_a["session"].post(f"{BASE_URL}/api/register-push", json={})
    assert r.status_code == 422


def test_create_contact_does_not_crash_with_placeholder_push(manager_a):
    """Smoke: creating contact still works; push to teammates is best-effort."""
    r = manager_a["session"].post(f"{BASE_URL}/api/contacts",
                                  json={"name": "TEST_PushSmoke",
                                        "company": "TEST_PSCo",
                                        "email": f"ps_{RUN_ID}@a.com"})
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["name"] == "TEST_PushSmoke"
    assert c["workspace_id"] == manager_a["workspace"]["id"]


def test_invite_redeem_does_not_crash_with_placeholder_push(manager_a):
    """Smoke: redeem still works end-to-end even with placeholder push key."""
    r = manager_a["session"].post(f"{BASE_URL}/api/auth/invite")
    assert r.status_code == 200
    code = r.json()["code"]
    s = _api()
    r2 = s.post(f"{BASE_URL}/api/auth/redeem",
                json={"code": code, "email": f"push_{RUN_ID}@example.com",
                      "password": "pass1234", "name": "Push Tester"})
    assert r2.status_code == 200, r2.text
    body = r2.json()
    assert body["user"]["role"] == "member"
    assert body["user"]["workspace_id"] == manager_a["workspace"]["id"]


def test_scheduler_running():
    """Confirm scheduler logged startup line."""
    import subprocess
    out = subprocess.run(
        ["bash", "-lc",
         "grep -h 'Scheduler started' /var/log/supervisor/backend.*.log | tail -1"],
        capture_output=True, text=True)
    assert "Scheduler started" in out.stdout, out.stdout
