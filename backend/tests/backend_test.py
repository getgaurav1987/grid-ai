"""
Grid AI backend integration tests.
Hits the public EXPO_PUBLIC_BACKEND_URL and validates all endpoints.
"""
import os
import re
import json
import time
import pytest
import requests
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
# Use the public Expo backend URL the mobile app actually calls
FRONTEND_ENV = Path(__file__).resolve().parents[2] / "frontend" / ".env"
load_dotenv(FRONTEND_ENV, override=False)
BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
assert BASE_URL, "EXPO_PUBLIC_BACKEND_URL must be set"

CARD_B64_PATH = "/tmp/card.b64"


@pytest.fixture(scope="session")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def card_b64():
    with open(CARD_B64_PATH) as f:
        return f.read().strip()


# ---------------- Health ----------------
def test_health(api):
    r = api.get(f"{BASE_URL}/api/")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body.get("status") == "ok"
    assert "Grid AI" in body.get("service", "")


# ---------------- User ----------------
def test_create_user_no_id_leak(api):
    payload = {"name": "TEST_User Aarav", "email": "test_user@example.com", "company": "TEST Co"}
    r = api.post(f"{BASE_URL}/api/user", json=payload)
    assert r.status_code == 200, r.text
    u = r.json()
    assert "_id" not in u
    assert u["name"] == payload["name"]
    assert u["email"] == payload["email"]
    assert u["credits"] == 25
    assert u["plan"] == "Free"
    # roundtrip GET
    r2 = api.get(f"{BASE_URL}/api/user/{u['id']}")
    assert r2.status_code == 200
    assert r2.json()["id"] == u["id"]


# ---------------- Scan ----------------
def test_scan_business_card(api, card_b64):
    r = api.post(f"{BASE_URL}/api/scan/business-card",
                 json={"image_base64": card_b64}, timeout=120)
    assert r.status_code == 200, r.text
    data = r.json()
    # Must extract at least one signal
    extracted = (data.get("name") or "").strip() or (data.get("email") or "").strip() or data.get("phones") or []
    assert extracted, f"OCR returned nothing useful: {data}"
    assert "_id" not in data


def test_scan_missing_image_returns_400(api):
    r = api.post(f"{BASE_URL}/api/scan/business-card", json={"image_base64": ""})
    assert r.status_code == 400


# ---------------- Contacts CRUD ----------------
@pytest.fixture(scope="session")
def created_contact(api):
    payload = {
        "name": "TEST_Contact Srujana",
        "title": "Founder",
        "company": "TEST_Mulpuri Exim",
        "email": "test_contact@example.com",
        "phones": ["+91 98765 11111"],
        "tags": ["TEST"],
        "event": "TEST_Event",
    }
    r = api.post(f"{BASE_URL}/api/contacts", json=payload)
    assert r.status_code == 200, r.text
    return r.json()


def test_contact_persisted_and_no_id_leak(api, created_contact):
    assert "_id" not in created_contact
    cid = created_contact["id"]
    r = api.get(f"{BASE_URL}/api/contacts/{cid}")
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "TEST_Contact Srujana"
    assert body["phones"] == ["+91 98765 11111"]


def test_list_contacts_search(api, created_contact):
    r = api.get(f"{BASE_URL}/api/contacts", params={"q": "Srujana"})
    assert r.status_code == 200
    arr = r.json()
    assert any(c["id"] == created_contact["id"] for c in arr)
    # search by company
    r2 = api.get(f"{BASE_URL}/api/contacts", params={"q": "Mulpuri"})
    assert r2.status_code == 200
    assert any(c["id"] == created_contact["id"] for c in r2.json())


def test_patch_contact(api, created_contact):
    cid = created_contact["id"]
    r = api.patch(f"{BASE_URL}/api/contacts/{cid}", json={"notes": "TEST_updated note"})
    assert r.status_code == 200
    assert r.json()["notes"] == "TEST_updated note"
    # verify persistence
    r2 = api.get(f"{BASE_URL}/api/contacts/{cid}")
    assert r2.json()["notes"] == "TEST_updated note"


# ---------------- Followups ----------------
@pytest.fixture(scope="session")
def created_followup(api, created_contact):
    r = api.post(f"{BASE_URL}/api/followups",
                 json={"contact_id": created_contact["id"], "due_in_days": 2, "channel": "whatsapp"})
    assert r.status_code == 200, r.text
    return r.json()


def test_followup_fields(created_followup, created_contact):
    assert created_followup["contact_id"] == created_contact["id"]
    assert created_followup["contact_name"] == created_contact["name"]
    assert created_followup["status"] == "pending"
    assert created_followup["channel"] == "whatsapp"
    assert "_id" not in created_followup


def test_followup_for_unknown_contact_404(api):
    r = api.post(f"{BASE_URL}/api/followups",
                 json={"contact_id": "does-not-exist", "due_in_days": 1})
    assert r.status_code == 404


def test_list_followups_status_filter(api, created_followup):
    r = api.get(f"{BASE_URL}/api/followups", params={"status": "pending"})
    assert r.status_code == 200
    arr = r.json()
    assert any(f["id"] == created_followup["id"] for f in arr)


def test_mark_followup_done(api, created_followup):
    r = api.patch(f"{BASE_URL}/api/followups/{created_followup['id']}/done")
    assert r.status_code == 200
    assert r.json()["status"] == "done"


def test_suggest_message(api, created_contact):
    r = api.post(f"{BASE_URL}/api/followups/suggest-message",
                 json={"contact_id": created_contact["id"], "tone": "friendly"}, timeout=120)
    assert r.status_code == 200, r.text
    msg = r.json().get("message", "")
    assert isinstance(msg, str) and len(msg.strip()) > 5


# ---------------- Campaigns ----------------
def test_campaign_crud(api):
    r = api.post(f"{BASE_URL}/api/campaigns",
                 json={"name": "TEST_Camp Q1", "channel": "email",
                       "audience_count": 10, "message": "Hello TEST"})
    assert r.status_code == 200, r.text
    c = r.json()
    assert c["name"] == "TEST_Camp Q1" and c["status"] == "draft"
    r2 = api.get(f"{BASE_URL}/api/campaigns")
    assert r2.status_code == 200
    assert any(x["id"] == c["id"] for x in r2.json())


# ---------------- Voice notes ----------------
def test_voicenote_crud(api):
    r = api.post(f"{BASE_URL}/api/voice-notes",
                 json={"title": "TEST_Note", "transcript": "this is a TEST", "duration_sec": 12})
    assert r.status_code == 200, r.text
    v = r.json()
    assert v["title"] == "TEST_Note"
    r2 = api.get(f"{BASE_URL}/api/voice-notes")
    assert any(x["id"] == v["id"] for x in r2.json())


# ---------------- Stats ----------------
def test_stats(api):
    r = api.get(f"{BASE_URL}/api/stats")
    assert r.status_code == 200
    d = r.json()
    for k in ("contacts", "pending_followups", "completed_followups", "campaigns"):
        assert k in d and isinstance(d[k], int)


# ---------------- Contact delete cascades followups ----------------
def test_delete_contact_cascades_followups(api):
    # create dedicated contact + followup
    c = api.post(f"{BASE_URL}/api/contacts",
                 json={"name": "TEST_Cascade", "company": "TEST_Cascade Co"}).json()
    f = api.post(f"{BASE_URL}/api/followups",
                 json={"contact_id": c["id"], "due_in_days": 1}).json()
    r = api.delete(f"{BASE_URL}/api/contacts/{c['id']}")
    assert r.status_code == 200
    # contact gone
    assert api.get(f"{BASE_URL}/api/contacts/{c['id']}").status_code == 404
    # followup also gone
    arr = api.get(f"{BASE_URL}/api/followups").json()
    assert not any(x["id"] == f["id"] for x in arr)
