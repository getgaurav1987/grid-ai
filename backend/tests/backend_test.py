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


# ---------------- Iteration 3: CSV export ----------------
def test_export_contacts_csv(api, created_contact):
    r = api.get(f"{BASE_URL}/api/contacts/export.csv", timeout=30)
    assert r.status_code == 200, r.text
    assert "text/csv" in r.headers.get("Content-Type", "")
    cd = r.headers.get("Content-Disposition", "")
    assert "attachment" in cd and ".csv" in cd
    body = r.text
    # Header row
    first = body.splitlines()[0]
    for col in ["Name", "Title", "Company", "Email", "Phones"]:
        assert col in first
    # Should contain at least our created TEST contact
    assert "TEST_Contact Srujana" in body


# ---------------- Iteration 3: vCard ----------------
def test_contact_vcard(api, created_contact):
    cid = created_contact["id"]
    r = api.get(f"{BASE_URL}/api/contacts/{cid}/vcard", timeout=30)
    assert r.status_code == 200, r.text
    assert "text/vcard" in r.headers.get("Content-Type", "")
    body = r.text
    assert body.startswith("BEGIN:VCARD")
    assert "END:VCARD" in body
    assert "FN:TEST_Contact Srujana" in body
    assert "TEL:+91 98765 11111" in body
    assert "EMAIL:test_contact@example.com" in body


def test_vcard_unknown_404(api):
    r = api.get(f"{BASE_URL}/api/contacts/does-not-exist/vcard")
    assert r.status_code == 404


# ---------------- Iteration 3: Translate ----------------
def test_translate_contact(api, created_contact):
    cid = created_contact["id"]
    r = api.post(f"{BASE_URL}/api/translate",
                 json={"contact_id": cid, "target_lang": "Spanish"}, timeout=120)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["id"] == cid
    assert body.get("translated_to") == "Spanish"
    assert "_id" not in body


def test_translate_unknown_404(api):
    r = api.post(f"{BASE_URL}/api/translate",
                 json={"contact_id": "missing", "target_lang": "Spanish"})
    assert r.status_code == 404


# ---------------- Iteration 3: Attachments ----------------
# Small but real JPEG (10x10 colorful) base64 — has actual content/edges.
_TINY_JPEG_B64 = (
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a"
    "HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAKAAoDASIA"
    "AhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQA"
    "AAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3"
    "ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWm"
    "p6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMB"
    "AAIRAxEAPwD3+iiigAooooAKKKKAP//Z"
).replace("\n", "")


def test_add_and_remove_attachment(api, created_contact):
    cid = created_contact["id"]
    r = api.post(f"{BASE_URL}/api/contacts/{cid}/attachments",
                 json={"kind": "document", "label": "TEST_doc", "image_b64": _TINY_JPEG_B64})
    assert r.status_code == 200, r.text
    att = r.json()
    assert att["kind"] == "document"
    assert att["label"] == "TEST_doc"
    aid = att["id"]
    assert aid

    # Verify it shows up on contact
    rc = api.get(f"{BASE_URL}/api/contacts/{cid}")
    assert rc.status_code == 200
    assert any(a["id"] == aid for a in rc.json().get("attachments", []))

    # Add a second attachment then ensure delete removes only that one
    r2 = api.post(f"{BASE_URL}/api/contacts/{cid}/attachments",
                  json={"kind": "selfie", "label": "TEST_selfie", "image_b64": _TINY_JPEG_B64})
    assert r2.status_code == 200
    aid2 = r2.json()["id"]

    rd = api.delete(f"{BASE_URL}/api/contacts/{cid}/attachments/{aid}")
    assert rd.status_code == 200
    rc2 = api.get(f"{BASE_URL}/api/contacts/{cid}").json()
    ids = [a["id"] for a in rc2.get("attachments", [])]
    assert aid not in ids
    assert aid2 in ids


def test_add_attachment_unknown_contact_404(api):
    r = api.post(f"{BASE_URL}/api/contacts/no-such/attachments",
                 json={"kind": "document", "image_b64": _TINY_JPEG_B64})
    assert r.status_code == 404


# ---------------- Iteration 3: detected_language on scan ----------------
def test_scan_returns_detected_language(api, card_b64):
    r = api.post(f"{BASE_URL}/api/scan/business-card",
                 json={"image_base64": card_b64}, timeout=120)
    assert r.status_code == 200
    data = r.json()
    assert "detected_language" in data
    assert isinstance(data["detected_language"], str)
    assert len(data["detected_language"]) > 0


# ---------------- Iteration 3: Whisper transcribe ----------------
def _make_tiny_wav() -> bytes:
    """1-second 16-bit mono 16kHz tone WAV."""
    import wave, struct, math, io as _io
    buf = _io.BytesIO()
    sr = 16000
    n = sr  # 1 second
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        frames = bytearray()
        for i in range(n):
            v = int(16000 * math.sin(2 * math.pi * 440 * i / sr))
            frames += struct.pack("<h", v)
        w.writeframes(bytes(frames))
    return buf.getvalue()


def test_transcribe_audio(api):
    wav_bytes = _make_tiny_wav()
    # Use a clean session — don't send the JSON Content-Type header
    files = {"file": ("test.wav", wav_bytes, "audio/wav")}
    r = requests.post(f"{BASE_URL}/api/transcribe", files=files, timeout=120)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "text" in body
    assert isinstance(body["text"], str)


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
