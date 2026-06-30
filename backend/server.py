from fastapi import FastAPI, APIRouter, HTTPException, UploadFile, File
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import io
import csv
import json
import re
import tempfile
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
from emergentintegrations.llm.openai.speech_to_text import OpenAISpeechToText

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')
GEMINI_MODEL = 'gemini-2.5-flash'

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


def now_iso():
    return datetime.now(timezone.utc).isoformat()


# ============== MODELS ==============
class UserProfile(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    email: Optional[str] = None
    company: Optional[str] = None
    role: Optional[str] = None
    credits: int = 25
    plan: str = "Free"
    created_at: str = Field(default_factory=now_iso)


class UserCreate(BaseModel):
    name: str
    email: Optional[str] = None
    company: Optional[str] = None
    role: Optional[str] = None


class Attachment(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    kind: str = "document"  # document / selfie
    label: Optional[str] = None
    image_b64: str
    created_at: str = Field(default_factory=now_iso)


class Contact(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    title: Optional[str] = None
    company: Optional[str] = None
    email: Optional[str] = None
    phones: List[str] = []
    address: Optional[str] = None
    website: Optional[str] = None
    linkedin: Optional[str] = None
    notes: Optional[str] = None
    tags: List[str] = []
    event: Optional[str] = None
    image_b64: Optional[str] = None        # front of card
    image_back_b64: Optional[str] = None   # back of card
    attachments: List[Attachment] = []
    original_lang: Optional[str] = None
    translated_to: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)


class ContactCreate(BaseModel):
    name: str
    title: Optional[str] = None
    company: Optional[str] = None
    email: Optional[str] = None
    phones: List[str] = []
    address: Optional[str] = None
    website: Optional[str] = None
    linkedin: Optional[str] = None
    notes: Optional[str] = None
    tags: List[str] = []
    event: Optional[str] = None
    image_b64: Optional[str] = None
    image_back_b64: Optional[str] = None


class ContactUpdate(BaseModel):
    name: Optional[str] = None
    title: Optional[str] = None
    company: Optional[str] = None
    email: Optional[str] = None
    phones: Optional[List[str]] = None
    address: Optional[str] = None
    website: Optional[str] = None
    linkedin: Optional[str] = None
    notes: Optional[str] = None
    tags: Optional[List[str]] = None
    event: Optional[str] = None


class ScanRequest(BaseModel):
    image_base64: str


class ScanResult(BaseModel):
    name: str = ""
    title: str = ""
    company: str = ""
    email: str = ""
    phones: List[str] = []
    address: str = ""
    website: str = ""
    linkedin: str = ""
    detected_language: str = ""


class Followup(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    contact_id: str
    contact_name: str
    contact_company: Optional[str] = None
    due_at: str
    channel: str = "whatsapp"
    status: str = "pending"
    suggested_message: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)


class FollowupCreate(BaseModel):
    contact_id: str
    due_in_days: int = 1
    channel: str = "whatsapp"


class SuggestMessageRequest(BaseModel):
    contact_id: str
    tone: str = "friendly"


class Campaign(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    channel: str
    audience_count: int = 0
    sent_count: int = 0
    status: str = "draft"
    message: str = ""
    created_at: str = Field(default_factory=now_iso)


class CampaignCreate(BaseModel):
    name: str
    channel: str
    audience_count: int = 0
    message: str = ""


class VoiceNote(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    transcript: str
    duration_sec: int = 0
    contact_id: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)


class VoiceNoteCreate(BaseModel):
    title: str
    transcript: str
    duration_sec: int = 0
    contact_id: Optional[str] = None


class TranslateRequest(BaseModel):
    contact_id: str
    target_lang: str = "English"


class AttachmentCreate(BaseModel):
    kind: str = "document"
    label: Optional[str] = None
    image_b64: str


# ============== HELPERS ==============
def parse_json_loose(text: str) -> dict:
    text = (text or "").strip()
    text = re.sub(r"^```(?:json)?", "", text).strip()
    text = re.sub(r"```$", "", text).strip()
    m = re.search(r"\{.*\}", text, re.DOTALL)
    if m:
        text = m.group(0)
    return json.loads(text)


def llm_chat(system: str, session_id: Optional[str] = None) -> LlmChat:
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "LLM key not configured")
    return LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id or f"s-{uuid.uuid4()}",
        system_message=system,
    ).with_model("gemini", GEMINI_MODEL)


# ============== USER ==============
@api_router.post("/user", response_model=UserProfile)
async def create_user(payload: UserCreate):
    u = UserProfile(**payload.dict())
    await db.users.insert_one(u.dict())
    return u


@api_router.get("/user/{user_id}", response_model=UserProfile)
async def get_user(user_id: str):
    doc = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "User not found")
    return UserProfile(**doc)


# ============== SCAN BUSINESS CARD ==============
SCAN_SYSTEM = (
    "You are an OCR + information-extraction engine for business cards. "
    "Given an image of a business card, return ONLY a single valid JSON object — "
    "no prose, no markdown, no code fences — with EXACTLY these keys: "
    "name, title, company, email, phones (array of strings), address, website, linkedin, detected_language. "
    "Use empty string \"\" or empty array [] for any missing field. "
    "Normalize phone numbers keeping country code if present. "
    "For detected_language, output the BCP-47 code of the dominant language (e.g. 'en', 'de', 'ja', 'zh', 'hi', 'fr')."
)


def _strip_b64(b: str) -> str:
    if b and b.startswith("data:"):
        return b.split(",", 1)[1] if "," in b else b
    return b


@api_router.post("/scan/business-card", response_model=ScanResult)
async def scan_business_card(req: ScanRequest):
    if not req.image_base64:
        raise HTTPException(400, "image_base64 required")
    b64 = _strip_b64(req.image_base64)
    chat = llm_chat(SCAN_SYSTEM)
    msg = UserMessage(
        text="Extract structured contact data from this business card. Return ONLY the JSON object.",
        file_contents=[ImageContent(image_base64=b64)],
    )
    try:
        resp = await chat.send_message(msg)
    except Exception as e:
        logger.exception("Gemini scan failed")
        raise HTTPException(502, f"AI extraction failed: {e}")
    try:
        data = parse_json_loose(resp if isinstance(resp, str) else str(resp))
    except Exception:
        data = {}
    phones = data.get("phones") or []
    if isinstance(phones, str):
        phones = [phones]
    if not phones and data.get("phone"):
        phones = [data["phone"]]
    return ScanResult(
        name=str(data.get("name") or ""),
        title=str(data.get("title") or ""),
        company=str(data.get("company") or ""),
        email=str(data.get("email") or ""),
        phones=[str(p) for p in phones if p],
        address=str(data.get("address") or ""),
        website=str(data.get("website") or ""),
        linkedin=str(data.get("linkedin") or ""),
        detected_language=str(data.get("detected_language") or ""),
    )


# ============== CONTACTS ==============
@api_router.post("/contacts", response_model=Contact)
async def create_contact(payload: ContactCreate):
    c = Contact(**payload.dict())
    await db.contacts.insert_one(c.dict())
    return c


@api_router.get("/contacts", response_model=List[Contact])
async def list_contacts(q: Optional[str] = None, limit: int = 200):
    filt = {}
    if q:
        rx = {"$regex": q, "$options": "i"}
        filt = {"$or": [{"name": rx}, {"company": rx}, {"email": rx}, {"title": rx}]}
    docs = await db.contacts.find(filt, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return [Contact(**d) for d in docs]


@api_router.get("/contacts/export.csv")
async def export_contacts_csv():
    docs = await db.contacts.find({}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Name", "Title", "Company", "Email", "Phones", "Address", "Website", "LinkedIn", "Event", "Created"])
    for d in docs:
        w.writerow([
            d.get("name", ""), d.get("title", ""), d.get("company", ""),
            d.get("email", ""), "; ".join(d.get("phones", []) or []),
            d.get("address", ""), d.get("website", ""), d.get("linkedin", ""),
            d.get("event", ""), d.get("created_at", ""),
        ])
    out.seek(0)
    return StreamingResponse(
        iter([out.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=grid_contacts.csv"},
    )


@api_router.get("/contacts/{contact_id}", response_model=Contact)
async def get_contact(contact_id: str):
    doc = await db.contacts.find_one({"id": contact_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")
    return Contact(**doc)


@api_router.patch("/contacts/{contact_id}", response_model=Contact)
async def update_contact(contact_id: str, payload: ContactUpdate):
    updates = {k: v for k, v in payload.dict().items() if v is not None}
    if updates:
        await db.contacts.update_one({"id": contact_id}, {"$set": updates})
    doc = await db.contacts.find_one({"id": contact_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")
    return Contact(**doc)


@api_router.delete("/contacts/{contact_id}")
async def delete_contact(contact_id: str):
    await db.contacts.delete_one({"id": contact_id})
    await db.followups.delete_many({"contact_id": contact_id})
    return {"ok": True}


@api_router.get("/contacts/{contact_id}/vcard")
async def contact_vcard(contact_id: str):
    doc = await db.contacts.find_one({"id": contact_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")

    def esc(s: str) -> str:
        return (s or "").replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;").replace("\n", "\\n")

    name = doc.get("name", "")
    parts = name.split(" ", 1)
    given = parts[0] if parts else ""
    family = parts[1] if len(parts) > 1 else ""

    lines = ["BEGIN:VCARD", "VERSION:3.0", f"N:{esc(family)};{esc(given)};;;", f"FN:{esc(name)}"]
    if doc.get("title"):
        lines.append(f"TITLE:{esc(doc['title'])}")
    if doc.get("company"):
        lines.append(f"ORG:{esc(doc['company'])}")
    if doc.get("email"):
        lines.append(f"EMAIL:{esc(doc['email'])}")
    for p in (doc.get("phones") or []):
        lines.append(f"TEL:{esc(p)}")
    if doc.get("address"):
        lines.append(f"ADR:;;{esc(doc['address'])};;;;")
    if doc.get("website"):
        lines.append(f"URL:{esc(doc['website'])}")
    if doc.get("linkedin"):
        lines.append(f"URL;TYPE=LinkedIn:{esc(doc['linkedin'])}")
    if doc.get("notes"):
        lines.append(f"NOTE:{esc(doc['notes'])}")
    lines.append("END:VCARD")
    body = "\r\n".join(lines) + "\r\n"
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", name) or "contact"
    return StreamingResponse(
        iter([body]),
        media_type="text/vcard",
        headers={"Content-Disposition": f"attachment; filename={safe}.vcf"},
    )


# Attachments ---
@api_router.post("/contacts/{contact_id}/attachments", response_model=Attachment)
async def add_attachment(contact_id: str, payload: AttachmentCreate):
    doc = await db.contacts.find_one({"id": contact_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")
    a = Attachment(**payload.dict())
    await db.contacts.update_one(
        {"id": contact_id},
        {"$push": {"attachments": a.dict()}},
    )
    return a


@api_router.delete("/contacts/{contact_id}/attachments/{attachment_id}")
async def remove_attachment(contact_id: str, attachment_id: str):
    await db.contacts.update_one(
        {"id": contact_id},
        {"$pull": {"attachments": {"id": attachment_id}}},
    )
    return {"ok": True}


# ============== TRANSLATE ==============
@api_router.post("/translate", response_model=Contact)
async def translate_contact(payload: TranslateRequest):
    doc = await db.contacts.find_one({"id": payload.contact_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")

    fields = {
        "name": doc.get("name", ""),
        "title": doc.get("title", ""),
        "company": doc.get("company", ""),
        "address": doc.get("address", ""),
        "notes": doc.get("notes", ""),
    }
    sys = (
        "You are a precise translator. Translate the values to the target language and return ONLY a JSON object "
        "with the same keys. Keep proper names in their original form (do not transliterate personal names)."
    )
    chat = llm_chat(sys)
    prompt = f"Target language: {payload.target_lang}\n\nFields:\n{json.dumps(fields, ensure_ascii=False)}"
    try:
        resp = await chat.send_message(UserMessage(text=prompt))
    except Exception as e:
        raise HTTPException(502, f"Translation failed: {e}")
    try:
        out = parse_json_loose(resp if isinstance(resp, str) else str(resp))
    except Exception:
        raise HTTPException(502, "Could not parse translation")

    updates = {
        "title": out.get("title", fields["title"]),
        "company": out.get("company", fields["company"]),
        "address": out.get("address", fields["address"]),
        "notes": out.get("notes", fields["notes"]),
        "translated_to": payload.target_lang,
    }
    await db.contacts.update_one({"id": payload.contact_id}, {"$set": updates})
    new_doc = await db.contacts.find_one({"id": payload.contact_id}, {"_id": 0})
    return Contact(**new_doc)


# ============== FOLLOWUPS ==============
@api_router.post("/followups", response_model=Followup)
async def create_followup(payload: FollowupCreate):
    contact = await db.contacts.find_one({"id": payload.contact_id}, {"_id": 0})
    if not contact:
        raise HTTPException(404, "Contact not found")
    due = datetime.now(timezone.utc) + timedelta(days=max(0, payload.due_in_days))
    f = Followup(
        contact_id=contact["id"],
        contact_name=contact["name"],
        contact_company=contact.get("company"),
        due_at=due.isoformat(),
        channel=payload.channel,
    )
    await db.followups.insert_one(f.dict())
    return f


@api_router.get("/followups", response_model=List[Followup])
async def list_followups(status: Optional[str] = None):
    filt = {}
    if status:
        filt["status"] = status
    docs = await db.followups.find(filt, {"_id": 0}).sort("due_at", 1).to_list(500)
    return [Followup(**d) for d in docs]


@api_router.patch("/followups/{followup_id}/done", response_model=Followup)
async def mark_done(followup_id: str):
    await db.followups.update_one({"id": followup_id}, {"$set": {"status": "done"}})
    doc = await db.followups.find_one({"id": followup_id}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Followup not found")
    return Followup(**doc)


@api_router.post("/followups/suggest-message")
async def suggest_message(payload: SuggestMessageRequest):
    contact = await db.contacts.find_one({"id": payload.contact_id}, {"_id": 0})
    if not contact:
        raise HTTPException(404, "Contact not found")
    sys = (
        "You write short, polished follow-up messages for business networking. "
        "Return ONLY the message body (1-3 short sentences), no greetings line breaks, no quotes."
    )
    chat = llm_chat(sys)
    prompt = (
        f"Write a {payload.tone} WhatsApp follow-up message to {contact.get('name')} "
        f"({contact.get('title') or 'professional'} at {contact.get('company') or 'their company'}). "
        f"Reference meeting at an event briefly. Keep under 240 chars."
    )
    try:
        resp = await chat.send_message(UserMessage(text=prompt))
    except Exception as e:
        raise HTTPException(502, f"AI suggestion failed: {e}")
    return {"message": (resp if isinstance(resp, str) else str(resp)).strip()}


# ============== CAMPAIGNS ==============
@api_router.post("/campaigns", response_model=Campaign)
async def create_campaign(payload: CampaignCreate):
    c = Campaign(**payload.dict())
    await db.campaigns.insert_one(c.dict())
    return c


@api_router.get("/campaigns", response_model=List[Campaign])
async def list_campaigns():
    docs = await db.campaigns.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [Campaign(**d) for d in docs]


# ============== VOICE NOTES ==============
@api_router.post("/voice-notes", response_model=VoiceNote)
async def create_voice_note(payload: VoiceNoteCreate):
    v = VoiceNote(**payload.dict())
    await db.voice_notes.insert_one(v.dict())
    return v


@api_router.get("/voice-notes", response_model=List[VoiceNote])
async def list_voice_notes():
    docs = await db.voice_notes.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [VoiceNote(**d) for d in docs]


# ============== TRANSCRIBE (Whisper) ==============
@api_router.post("/transcribe")
async def transcribe(file: UploadFile = File(...), language: Optional[str] = None):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "LLM key not configured")
    ext = (file.filename or "audio.m4a").split(".")[-1].lower()
    if ext not in ["mp3", "mp4", "m4a", "wav", "webm", "mpga", "mpeg"]:
        ext = "m4a"
    raw = await file.read()
    if len(raw) > 24 * 1024 * 1024:
        raise HTTPException(413, "Audio too large (max ~24MB)")

    tmp = tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False)
    try:
        tmp.write(raw)
        tmp.flush()
        tmp.close()
        stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY)
        # OpenAI SDK requires `file` to be bytes / file-like / (name, bytes, mime) tuple — not a path str.
        mime_map = {"wav": "audio/wav", "mp3": "audio/mpeg", "mp4": "audio/mp4",
                    "m4a": "audio/mp4", "webm": "audio/webm", "mpga": "audio/mpeg",
                    "mpeg": "audio/mpeg"}
        mime = mime_map.get(ext, "audio/m4a")
        with open(tmp.name, "rb") as fh:
            file_bytes = fh.read()
        kwargs = {
            "file": (f"audio.{ext}", file_bytes, mime),
            "model": "whisper-1",
            "response_format": "json",
        }
        if language:
            kwargs["language"] = language
        resp = await stt.transcribe(**kwargs)
        text = ""
        if hasattr(resp, "text"):
            text = resp.text
        elif isinstance(resp, dict):
            text = resp.get("text", "")
        else:
            text = str(resp)
        return {"text": text}
    except Exception as e:
        logger.exception("Whisper transcription failed")
        raise HTTPException(502, f"Transcription failed: {e}")
    finally:
        try:
            os.unlink(tmp.name)
        except Exception:
            pass


# ============== STATS ==============
@api_router.get("/stats")
async def stats():
    contacts = await db.contacts.count_documents({})
    pending = await db.followups.count_documents({"status": "pending"})
    done = await db.followups.count_documents({"status": "done"})
    campaigns = await db.campaigns.count_documents({})
    return {
        "contacts": contacts,
        "pending_followups": pending,
        "completed_followups": done,
        "campaigns": campaigns,
    }


@api_router.get("/")
async def root():
    return {"service": "Grid AI", "status": "ok"}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
