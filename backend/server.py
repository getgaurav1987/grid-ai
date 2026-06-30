from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import json
import re
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')
GEMINI_MODEL = 'gemini-3-flash-preview'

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
    image_b64: Optional[str] = None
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


class Followup(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    contact_id: str
    contact_name: str
    contact_company: Optional[str] = None
    due_at: str
    channel: str = "whatsapp"  # whatsapp / email
    status: str = "pending"  # pending / done / snoozed
    suggested_message: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)


class FollowupCreate(BaseModel):
    contact_id: str
    due_in_days: int = 1
    channel: str = "whatsapp"


class SuggestMessageRequest(BaseModel):
    contact_id: str
    tone: str = "friendly"  # friendly / formal / casual


class Campaign(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    channel: str  # email / whatsapp
    audience_count: int = 0
    sent_count: int = 0
    status: str = "draft"  # draft / scheduled / sending / completed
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


# ============== HELPERS ==============
def strip_id(doc: dict) -> dict:
    if not doc:
        return doc
    doc.pop("_id", None)
    return doc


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
    "name, title, company, email, phones (array of strings), address, website, linkedin. "
    "Use empty string \"\" or empty array [] for any missing field. "
    "Normalize phone numbers keeping country code if present."
)


def _parse_json_loose(text: str) -> dict:
    text = text.strip()
    # remove code fences
    text = re.sub(r"^```(?:json)?", "", text).strip()
    text = re.sub(r"```$", "", text).strip()
    # extract first {...} block
    m = re.search(r"\{.*\}", text, re.DOTALL)
    if m:
        text = m.group(0)
    return json.loads(text)


@api_router.post("/scan/business-card", response_model=ScanResult)
async def scan_business_card(req: ScanRequest):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "LLM key not configured")
    if not req.image_base64:
        raise HTTPException(400, "image_base64 required")

    # strip data URL prefix if present
    b64 = req.image_base64
    if b64.startswith("data:"):
        b64 = b64.split(",", 1)[1] if "," in b64 else b64

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"scan-{uuid.uuid4()}",
        system_message=SCAN_SYSTEM,
    ).with_model("gemini", GEMINI_MODEL)

    image = ImageContent(image_base64=b64)
    msg = UserMessage(
        text="Extract structured contact data from this business card. Return ONLY the JSON object.",
        file_contents=[image],
    )

    try:
        resp = await chat.send_message(msg)
    except Exception as e:
        logger.exception("Gemini scan failed")
        raise HTTPException(502, f"AI extraction failed: {e}")

    text = resp if isinstance(resp, str) else str(resp)
    try:
        data = _parse_json_loose(text)
    except Exception:
        logger.error("Bad JSON from model: %s", text[:400])
        data = {}

    # normalize phones - accept "phone" singular too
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
    if not EMERGENT_LLM_KEY:
        raise HTTPException(500, "LLM key not configured")

    sys = (
        "You write short, polished follow-up messages for business networking. "
        "Return ONLY the message body (1-3 short sentences), no greetings line breaks, no quotes."
    )
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"fmsg-{uuid.uuid4()}",
        system_message=sys,
    ).with_model("gemini", GEMINI_MODEL)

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


# ============== HEALTH ==============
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
