from fastapi import FastAPI, APIRouter, HTTPException, UploadFile, File, Depends, Header
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import io
import csv
import json
import re
import secrets
import tempfile
import logging
import asyncio
from pathlib import Path
from pydantic import BaseModel, Field, field_validator
from typing import List, Optional, Tuple
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
from jose import jwt, JWTError
import httpx

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
from emergentintegrations.llm.openai.speech_to_text import OpenAISpeechToText
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')
JWT_SECRET = os.environ.get('JWT_SECRET', 'dev-secret')
JWT_ALG = os.environ.get('JWT_ALG', 'HS256')
JWT_EXPIRE_DAYS = int(os.environ.get('JWT_EXPIRE_DAYS', '7'))
GEMINI_MODEL = 'gemini-2.5-flash'

PUSH_BASE_URL = "https://integrations.emergentagent.com"
PUSH_KEY = os.environ.get("EMERGENT_PUSH_KEY", "placeholder")
_push_client = httpx.AsyncClient(
    base_url=PUSH_BASE_URL,
    headers={"X-Push-Key": PUSH_KEY},
    timeout=10.0,
)

app = FastAPI()
api_router = APIRouter(prefix="/api")
scheduler = AsyncIOScheduler(timezone="UTC")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def new_id():
    return str(uuid.uuid4())


# ============== AUTH HELPERS ==============
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode('utf-8'), hashed.encode('utf-8'))
    except Exception:
        return False


def make_token(user_id: str, workspace_id: str, role: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=JWT_EXPIRE_DAYS)
    return jwt.encode(
        {"sub": user_id, "workspace_id": workspace_id, "role": role, "exp": exp},
        JWT_SECRET, algorithm=JWT_ALG,
    )


async def get_current(authorization: Optional[str] = Header(None)) -> Tuple[dict, dict]:
    if not authorization or not authorization.lower().startswith('bearer '):
        raise HTTPException(401, "Missing bearer token")
    token = authorization.split(' ', 1)[1].strip()
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except JWTError:
        raise HTTPException(401, "Invalid or expired token")
    user = await db.users.find_one({"id": payload['sub']}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(401, "User not found")
    ws = await db.workspaces.find_one({"id": payload['workspace_id']}, {"_id": 0})
    if not ws:
        raise HTTPException(401, "Workspace not found")
    user['role'] = payload.get('role', user.get('role'))
    return user, ws


# ============== MODELS ==============
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _norm_email(v: str) -> str:
    v = (v or "").strip().lower()
    if not _EMAIL_RE.match(v):
        raise ValueError("Please enter a valid email address")
    return v


class SignupReq(BaseModel):
    email: str
    password: str
    name: str
    workspace_name: Optional[str] = None

    @field_validator('email')
    @classmethod
    def _v_email(cls, v: str) -> str: return _norm_email(v)


class LoginReq(BaseModel):
    email: str
    password: str

    @field_validator('email')
    @classmethod
    def _v_email(cls, v: str) -> str: return _norm_email(v)


class RedeemReq(BaseModel):
    code: str
    email: str
    password: str
    name: str

    @field_validator('email')
    @classmethod
    def _v_email(cls, v: str) -> str: return _norm_email(v)


class UserOut(BaseModel):
    id: str
    name: str
    email: str
    role: str
    workspace_id: str
    created_at: str


class WorkspaceOut(BaseModel):
    id: str
    name: str
    owner_user_id: str
    webhook_url: Optional[str] = None
    created_at: str


class WebhookSet(BaseModel):
    webhook_url: Optional[str] = None


class Attachment(BaseModel):
    id: str = Field(default_factory=new_id)
    kind: str = "document"  # document / selfie / product / video
    label: Optional[str] = None
    image_b64: Optional[str] = None
    video_url: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)


class Contact(BaseModel):
    id: str = Field(default_factory=new_id)
    workspace_id: str
    owner_user_id: str
    owner_name: Optional[str] = None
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
    attachments: List[Attachment] = []
    lead_status: str = "warm"  # hot / warm / cold
    original_lang: Optional[str] = None
    translated_to: Optional[str] = None
    public_slug: Optional[str] = None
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
    lead_status: Optional[str] = None
    original_lang: Optional[str] = None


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
    lead_status: Optional[str] = None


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
    lead_status_suggestion: str = "warm"


class MatchRequest(BaseModel):
    name: str = ""
    email: str = ""
    phones: List[str] = []
    company: str = ""


class MatchResult(BaseModel):
    is_match: bool = False
    contact_id: Optional[str] = None
    reason: str = ""
    candidates: List[dict] = []
    changes: dict = {}  # {field: new_value} fields that differ in the new scan


class MergeRequest(BaseModel):
    contact_id: str
    new_data: ContactCreate
    accept_changes: bool = True


class Followup(BaseModel):
    id: str = Field(default_factory=new_id)
    workspace_id: str
    contact_id: str
    contact_name: str
    contact_company: Optional[str] = None
    owner_user_id: str
    due_at: str
    channel: str = "whatsapp"
    status: str = "pending"
    created_at: str = Field(default_factory=now_iso)


class FollowupCreate(BaseModel):
    contact_id: str
    due_in_days: int = 1
    channel: str = "whatsapp"


class Appointment(BaseModel):
    id: str = Field(default_factory=new_id)
    workspace_id: str
    owner_user_id: str
    contact_id: Optional[str] = None
    title: str
    start_at: str
    end_at: Optional[str] = None
    location: Optional[str] = None
    notes: Optional[str] = None
    source: str = "manual"  # manual / voice
    created_at: str = Field(default_factory=now_iso)


class AppointmentCreate(BaseModel):
    title: str
    start_at: str
    end_at: Optional[str] = None
    location: Optional[str] = None
    notes: Optional[str] = None
    contact_id: Optional[str] = None


class ParseVoiceReq(BaseModel):
    transcript: str
    contact_id: Optional[str] = None


class Campaign(BaseModel):
    id: str = Field(default_factory=new_id)
    workspace_id: str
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
    id: str = Field(default_factory=new_id)
    workspace_id: str
    owner_user_id: str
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
    kind: str = "document"  # document / selfie / product / video
    label: Optional[str] = None
    image_b64: Optional[str] = None
    video_url: Optional[str] = None


# ============== UTILS ==============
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


def _strip_b64(b: str) -> str:
    if b and b.startswith("data:"):
        return b.split(",", 1)[1] if "," in b else b
    return b


def digits(s: str) -> str:
    return re.sub(r"\D", "", s or "")


async def fire_webhook(workspace_id: str, event: str, payload: dict):
    ws = await db.workspaces.find_one({"id": workspace_id}, {"_id": 0})
    url = (ws or {}).get('webhook_url')
    if not url:
        return
    async def _send():
        try:
            async with httpx.AsyncClient(timeout=8) as c:
                await c.post(url, json={"event": event, "data": payload})
        except Exception:
            logger.warning("Webhook post failed")
    asyncio.create_task(_send())


# ============== PUSH NOTIFICATIONS ==============
class RegisterPushBody(BaseModel):
    platform: str  # "android" | "ios"
    device_token: str


async def send_push(recipients: List[str], data: dict, idempotency_key: Optional[str] = None) -> None:
    if not recipients:
        return
    chunks = [recipients[i:i + 100] for i in range(0, len(recipients), 100)]
    for chunk in chunks:
        payload: dict = {"recipients": chunk, "data": data}
        if idempotency_key:
            payload["$idempotency_key"] = idempotency_key
        try:
            resp = await _push_client.post("/api/v1/push/trigger", json=payload)
            if resp.status_code == 401:
                logger.warning("Push: EMERGENT_PUSH_KEY missing/invalid")
            elif resp.status_code >= 400:
                logger.warning(f"Push send failed: {resp.status_code} {resp.text[:200]}")
        except Exception as e:
            logger.warning(f"Push send exception (non-blocking): {e}")


async def workspace_user_ids(workspace_id: str, exclude_user_id: Optional[str] = None) -> List[str]:
    docs = await db.users.find({"workspace_id": workspace_id}, {"_id": 0, "id": 1}).to_list(500)
    ids = [d['id'] for d in docs]
    if exclude_user_id:
        ids = [i for i in ids if i != exclude_user_id]
    return ids


@api_router.post("/register-push", status_code=201)
async def register_push(body: RegisterPushBody, current=Depends(get_current)):
    user, _ = current
    # In preview/dev the key is "placeholder"; deployment swaps it for the real value.
    if not PUSH_KEY or PUSH_KEY == "placeholder":
        return {"status": "deferred", "reason": "push key not provisioned yet (will activate on deploy)"}
    try:
        resp = await _push_client.post(
            "/api/v1/push/users/register",
            json={"user_id": user['id'], "platform": body.platform, "device_token": body.device_token},
        )
        if resp.status_code == 401:
            return {"status": "deferred", "reason": "push key invalid"}
        if resp.status_code >= 500:
            return {"status": "deferred", "reason": "provider 5xx"}
        resp.raise_for_status()
    except HTTPException:
        raise
    except Exception as e:
        logger.warning(f"Push register failed: {e}")
        return {"status": "deferred"}
    return {"status": "registered"}


# ============== AUTH ROUTES ==============
@api_router.post("/auth/signup")
async def signup(payload: SignupReq):
    if await db.users.find_one({"email": payload.email.lower()}):
        raise HTTPException(400, "Email already registered")
    ws_id = new_id()
    user_id = new_id()
    ws_doc = {
        "id": ws_id,
        "name": payload.workspace_name or f"{payload.name}'s Workspace",
        "owner_user_id": user_id,
        "webhook_url": None,
        "created_at": now_iso(),
    }
    user_doc = {
        "id": user_id,
        "name": payload.name,
        "email": payload.email.lower(),
        "password_hash": hash_password(payload.password),
        "workspace_id": ws_id,
        "role": "manager",
        "created_at": now_iso(),
    }
    await db.workspaces.insert_one(ws_doc)
    await db.users.insert_one(user_doc)
    ws_doc.pop("_id", None)
    user_doc.pop("_id", None)
    token = make_token(user_id, ws_id, "manager")
    return {
        "token": token,
        "user": {k: v for k, v in user_doc.items() if k != "password_hash"},
        "workspace": ws_doc,
    }


@api_router.post("/auth/login")
async def login(payload: LoginReq):
    u = await db.users.find_one({"email": payload.email.lower()})
    if not u or not verify_password(payload.password, u.get('password_hash', '')):
        raise HTTPException(400, "Incorrect email or password")
    ws = await db.workspaces.find_one({"id": u['workspace_id']}, {"_id": 0})
    token = make_token(u['id'], u['workspace_id'], u.get('role', 'member'))
    u.pop("_id", None)
    u.pop("password_hash", None)
    return {"token": token, "user": u, "workspace": ws}


@api_router.get("/auth/me")
async def me(current=Depends(get_current)):
    user, ws = current
    return {"user": user, "workspace": ws}


@api_router.post("/auth/invite")
async def create_invite(current=Depends(get_current)):
    user, ws = current
    if user.get('role') != 'manager':
        raise HTTPException(403, "Only managers can create invites")
    code = secrets.token_urlsafe(8)
    await db.invites.insert_one({
        "id": new_id(),
        "code": code,
        "workspace_id": ws['id'],
        "invited_by": user['id'],
        "used": False,
        "created_at": now_iso(),
    })
    return {"code": code, "workspace_name": ws['name']}


@api_router.post("/auth/redeem")
async def redeem(payload: RedeemReq):
    inv = await db.invites.find_one({"code": payload.code, "used": False})
    if not inv:
        raise HTTPException(400, "Invalid or used invite code")
    if await db.users.find_one({"email": payload.email.lower()}):
        raise HTTPException(400, "Email already registered")
    ws = await db.workspaces.find_one({"id": inv['workspace_id']}, {"_id": 0})
    if not ws:
        raise HTTPException(400, "Workspace not found")
    user_id = new_id()
    user_doc = {
        "id": user_id,
        "name": payload.name,
        "email": payload.email.lower(),
        "password_hash": hash_password(payload.password),
        "workspace_id": ws['id'],
        "role": "member",
        "created_at": now_iso(),
    }
    await db.users.insert_one(user_doc)
    await db.invites.update_one({"id": inv['id']}, {"$set": {"used": True}})
    user_doc.pop("_id", None)
    # Notify manager
    try:
        await send_push(
            recipients=[ws['owner_user_id']],
            data={
                "title": "Teammate joined",
                "message": f"{payload.name} joined {ws['name']}",
                "action_url": "/(tabs)/profile",
            },
            idempotency_key=f"redeem-{user_id}",
        )
    except Exception as e:
        logger.warning(f"Push (invite.redeemed) skipped: {e}")
    token = make_token(user_id, ws['id'], "member")
    return {
        "token": token,
        "user": {k: v for k, v in user_doc.items() if k != "password_hash"},
        "workspace": ws,
    }


@api_router.get("/team")
async def team(current=Depends(get_current)):
    user, ws = current
    members = await db.users.find({"workspace_id": ws['id']}, {"_id": 0, "password_hash": 0}).to_list(200)
    # Per-member contact counts
    pipeline = [
        {"$match": {"workspace_id": ws['id']}},
        {"$group": {"_id": "$owner_user_id", "count": {"$sum": 1}}},
    ]
    rows = await db.contacts.aggregate(pipeline).to_list(500)
    counts = {r['_id']: r['count'] for r in rows}
    for m in members:
        m['contact_count'] = counts.get(m['id'], 0)
    return {"workspace": ws, "members": members, "is_manager": user.get('role') == 'manager'}


@api_router.patch("/workspace/webhook")
async def set_webhook(payload: WebhookSet, current=Depends(get_current)):
    user, ws = current
    if user.get('role') != 'manager':
        raise HTTPException(403, "Only managers can configure webhook")
    await db.workspaces.update_one({"id": ws['id']}, {"$set": {"webhook_url": payload.webhook_url}})
    new_ws = await db.workspaces.find_one({"id": ws['id']}, {"_id": 0})
    return new_ws


# ============== SCAN ==============
SCAN_SYSTEM = (
    "You are an OCR + information-extraction engine for business cards. "
    "Given an image of a business card, return ONLY a single valid JSON object — "
    "no prose, no markdown, no code fences — with EXACTLY these keys: "
    "name, title, company, email, phones (array of strings), address, website, linkedin, "
    "detected_language, lead_status_suggestion. "
    "lead_status_suggestion is one of 'hot' / 'warm' / 'cold' inferred from role seniority + decision-maker signals "
    "(C-level/Founder/VP/Head = hot, manager/director = warm, junior/intern = cold). "
    "Use empty string \"\" or empty array [] for missing fields. detected_language is a BCP-47 code."
)


@api_router.post("/scan/business-card", response_model=ScanResult)
async def scan_business_card(req: ScanRequest, _=Depends(get_current)):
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
    suggestion = (data.get("lead_status_suggestion") or "warm").lower()
    if suggestion not in ("hot", "warm", "cold"):
        suggestion = "warm"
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
        lead_status_suggestion=suggestion,
    )


# ============== DEDUP MATCHER ==============
@api_router.post("/contacts/match", response_model=MatchResult)
async def match_contact(req: MatchRequest, current=Depends(get_current)):
    _, ws = current
    # Build candidate filter: same workspace, same name OR same email OR phone digit overlap
    or_clauses = []
    if req.email:
        or_clauses.append({"email": {"$regex": f"^{re.escape(req.email)}$", "$options": "i"}})
    for p in req.phones[:3]:
        d = digits(p)
        if len(d) >= 7:
            tail = d[-7:]
            or_clauses.append({"phones": {"$regex": tail}})
    if req.name:
        or_clauses.append({"name": {"$regex": f"^{re.escape(req.name)}$", "$options": "i"}})
    if not or_clauses:
        return MatchResult()
    candidates = await db.contacts.find(
        {"workspace_id": ws['id'], "$or": or_clauses},
        {"_id": 0},
    ).limit(5).to_list(5)
    if not candidates:
        return MatchResult()

    # Ask Gemini to decide
    sys = (
        "You are matching a newly-scanned business card against existing contacts. "
        "Decide if any candidate is the SAME PERSON (allow phone/email changes, name spelling variants, role moves). "
        "Output ONLY JSON: {is_match: bool, contact_id: string|null, reason: string, "
        "changes: {field: new_value}}. Only include fields in `changes` that are populated in the new scan and differ from the candidate."
    )
    chat = llm_chat(sys)
    prompt = json.dumps({
        "new": req.dict(),
        "candidates": [{
            "id": c['id'], "name": c.get('name'), "email": c.get('email'),
            "phones": c.get('phones'), "company": c.get('company'), "title": c.get('title'),
        } for c in candidates],
    }, ensure_ascii=False)
    try:
        resp = await chat.send_message(UserMessage(text=prompt))
        data = parse_json_loose(resp if isinstance(resp, str) else str(resp))
    except Exception as e:
        logger.warning(f"match LLM failed: {e}")
        data = {}
    return MatchResult(
        is_match=bool(data.get("is_match")),
        contact_id=data.get("contact_id"),
        reason=str(data.get("reason") or ""),
        candidates=[{"id": c['id'], "name": c.get('name'), "company": c.get('company'),
                     "email": c.get('email'), "phones": c.get('phones', [])} for c in candidates],
        changes=data.get("changes") or {},
    )


@api_router.post("/contacts/merge", response_model=Contact)
async def merge_contact(req: MergeRequest, current=Depends(get_current)):
    user, ws = current
    existing = await db.contacts.find_one({"id": req.contact_id, "workspace_id": ws['id']}, {"_id": 0})
    if not existing:
        raise HTTPException(404, "Contact not found")
    new = req.new_data.dict(exclude_unset=False)
    # Merge: fill empty fields and accept changes if accept_changes=True
    updates = {}
    for k, v in new.items():
        if v in (None, "", []):
            continue
        if k == "phones":
            merged = list({*(existing.get('phones') or []), *(v or [])})
            updates['phones'] = merged
            continue
        cur = existing.get(k)
        if cur in (None, ""):
            updates[k] = v
        elif req.accept_changes and v != cur:
            updates[k] = v
    if updates:
        await db.contacts.update_one({"id": req.contact_id}, {"$set": updates})
    doc = await db.contacts.find_one({"id": req.contact_id}, {"_id": 0})
    await fire_webhook(ws['id'], "contact.updated", doc)
    return Contact(**doc)


# ============== CONTACTS ==============
@api_router.post("/contacts", response_model=Contact)
async def create_contact(payload: ContactCreate, current=Depends(get_current)):
    user, ws = current
    c = Contact(
        workspace_id=ws['id'],
        owner_user_id=user['id'],
        owner_name=user.get('name'),
        public_slug=secrets.token_urlsafe(6),
        **payload.dict(exclude_none=True),
    )
    await db.contacts.insert_one(c.dict())
    await fire_webhook(ws['id'], "contact.created", c.dict())
    # Notify other workspace members
    try:
        recipients = await workspace_user_ids(ws['id'], exclude_user_id=user['id'])
        if recipients:
            await send_push(
                recipients=recipients,
                data={
                    "title": f"New contact in {ws['name']}",
                    "message": f"{user.get('name')} added {c.name}{(' from ' + c.company) if c.company else ''}",
                    "action_url": f"/contact/{c.id}",
                },
                idempotency_key=f"contact-created-{c.id}",
            )
    except Exception as e:
        logger.warning(f"Push (contact.created) skipped: {e}")
    return c


@api_router.get("/contacts", response_model=List[Contact])
async def list_contacts(q: Optional[str] = None, lead_status: Optional[str] = None,
                        owner_user_id: Optional[str] = None, limit: int = 200,
                        current=Depends(get_current)):
    _, ws = current
    filt: dict = {"workspace_id": ws['id']}
    if q:
        rx = {"$regex": q, "$options": "i"}
        filt["$or"] = [{"name": rx}, {"company": rx}, {"email": rx}, {"title": rx}]
    if lead_status:
        filt["lead_status"] = lead_status
    if owner_user_id:
        filt["owner_user_id"] = owner_user_id
    docs = await db.contacts.find(filt, {"_id": 0}).sort("created_at", -1).to_list(limit)
    return [Contact(**d) for d in docs]


@api_router.get("/contacts/export.csv")
async def export_contacts_csv(current=Depends(get_current)):
    _, ws = current
    docs = await db.contacts.find({"workspace_id": ws['id']}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Name", "Title", "Company", "Email", "Phones", "Address", "Website", "LinkedIn",
                "Lead Status", "Owner", "Event", "Created"])
    for d in docs:
        w.writerow([
            d.get("name", ""), d.get("title", ""), d.get("company", ""),
            d.get("email", ""), "; ".join(d.get("phones", []) or []),
            d.get("address", ""), d.get("website", ""), d.get("linkedin", ""),
            d.get("lead_status", ""), d.get("owner_name", ""),
            d.get("event", ""), d.get("created_at", ""),
        ])
    out.seek(0)
    return StreamingResponse(
        iter([out.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=grid_contacts.csv"},
    )


@api_router.get("/contacts/{contact_id}", response_model=Contact)
async def get_contact(contact_id: str, current=Depends(get_current)):
    _, ws = current
    doc = await db.contacts.find_one({"id": contact_id, "workspace_id": ws['id']}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")
    return Contact(**doc)


@api_router.patch("/contacts/{contact_id}", response_model=Contact)
async def update_contact(contact_id: str, payload: ContactUpdate, current=Depends(get_current)):
    _, ws = current
    updates = {k: v for k, v in payload.dict().items() if v is not None}
    if updates:
        await db.contacts.update_one({"id": contact_id, "workspace_id": ws['id']}, {"$set": updates})
    doc = await db.contacts.find_one({"id": contact_id, "workspace_id": ws['id']}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")
    return Contact(**doc)


@api_router.delete("/contacts/{contact_id}")
async def delete_contact(contact_id: str, current=Depends(get_current)):
    _, ws = current
    await db.contacts.delete_one({"id": contact_id, "workspace_id": ws['id']})
    await db.followups.delete_many({"contact_id": contact_id, "workspace_id": ws['id']})
    return {"ok": True}


@api_router.get("/contacts/{contact_id}/vcard")
async def contact_vcard(contact_id: str, current=Depends(get_current)):
    _, ws = current
    doc = await db.contacts.find_one({"id": contact_id, "workspace_id": ws['id']}, {"_id": 0})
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


@api_router.post("/contacts/{contact_id}/attachments", response_model=Attachment)
async def add_attachment(contact_id: str, payload: AttachmentCreate, current=Depends(get_current)):
    _, ws = current
    doc = await db.contacts.find_one({"id": contact_id, "workspace_id": ws['id']}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")
    a = Attachment(**payload.dict())
    await db.contacts.update_one(
        {"id": contact_id, "workspace_id": ws['id']},
        {"$push": {"attachments": a.dict()}},
    )
    return a


@api_router.delete("/contacts/{contact_id}/attachments/{attachment_id}")
async def remove_attachment(contact_id: str, attachment_id: str, current=Depends(get_current)):
    _, ws = current
    await db.contacts.update_one(
        {"id": contact_id, "workspace_id": ws['id']},
        {"$pull": {"attachments": {"id": attachment_id}}},
    )
    return {"ok": True}


# Public profile (no auth) — only returns sanitized info
@api_router.get("/public/contact/{slug}")
async def public_profile(slug: str):
    doc = await db.contacts.find_one({"public_slug": slug}, {
        "_id": 0, "owner_user_id": 0, "workspace_id": 0, "notes": 0, "lead_status": 0,
    })
    if not doc:
        raise HTTPException(404, "Profile not found")
    return doc


# ============== TRANSLATE ==============
@api_router.post("/translate", response_model=Contact)
async def translate_contact(payload: TranslateRequest, current=Depends(get_current)):
    _, ws = current
    doc = await db.contacts.find_one({"id": payload.contact_id, "workspace_id": ws['id']}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Contact not found")
    fields = {
        "name": doc.get("name", ""), "title": doc.get("title", ""),
        "company": doc.get("company", ""), "address": doc.get("address", ""),
        "notes": doc.get("notes", ""),
    }
    sys = (
        "You are a precise translator. Translate the values to the target language and return ONLY a JSON object "
        "with the same keys. Keep proper names in their original form."
    )
    chat = llm_chat(sys)
    prompt = f"Target language: {payload.target_lang}\n\nFields:\n{json.dumps(fields, ensure_ascii=False)}"
    try:
        resp = await chat.send_message(UserMessage(text=prompt))
        out = parse_json_loose(resp if isinstance(resp, str) else str(resp))
    except Exception as e:
        raise HTTPException(502, f"Translation failed: {e}")
    updates = {
        "title": out.get("title", fields["title"]),
        "company": out.get("company", fields["company"]),
        "address": out.get("address", fields["address"]),
        "notes": out.get("notes", fields["notes"]),
        "translated_to": payload.target_lang,
    }
    await db.contacts.update_one({"id": payload.contact_id, "workspace_id": ws['id']}, {"$set": updates})
    new_doc = await db.contacts.find_one({"id": payload.contact_id, "workspace_id": ws['id']}, {"_id": 0})
    return Contact(**new_doc)


# ============== FOLLOWUPS ==============
@api_router.post("/followups", response_model=Followup)
async def create_followup(payload: FollowupCreate, current=Depends(get_current)):
    user, ws = current
    contact = await db.contacts.find_one({"id": payload.contact_id, "workspace_id": ws['id']}, {"_id": 0})
    if not contact:
        raise HTTPException(404, "Contact not found")
    due = datetime.now(timezone.utc) + timedelta(days=max(0, payload.due_in_days))
    f = Followup(
        workspace_id=ws['id'],
        owner_user_id=user['id'],
        contact_id=contact["id"],
        contact_name=contact["name"],
        contact_company=contact.get("company"),
        due_at=due.isoformat(),
        channel=payload.channel,
    )
    await db.followups.insert_one(f.dict())
    return f


@api_router.get("/followups", response_model=List[Followup])
async def list_followups(status: Optional[str] = None, current=Depends(get_current)):
    _, ws = current
    filt: dict = {"workspace_id": ws['id']}
    if status:
        filt["status"] = status
    docs = await db.followups.find(filt, {"_id": 0}).sort("due_at", 1).to_list(500)
    return [Followup(**d) for d in docs]


@api_router.patch("/followups/{followup_id}/done", response_model=Followup)
async def mark_done(followup_id: str, current=Depends(get_current)):
    _, ws = current
    await db.followups.update_one({"id": followup_id, "workspace_id": ws['id']}, {"$set": {"status": "done"}})
    doc = await db.followups.find_one({"id": followup_id, "workspace_id": ws['id']}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Followup not found")
    return Followup(**doc)


class SuggestMessageRequest(BaseModel):
    contact_id: str
    tone: str = "friendly"


@api_router.post("/followups/suggest-message")
async def suggest_message(payload: SuggestMessageRequest, current=Depends(get_current)):
    _, ws = current
    contact = await db.contacts.find_one({"id": payload.contact_id, "workspace_id": ws['id']}, {"_id": 0})
    if not contact:
        raise HTTPException(404, "Contact not found")
    sys = (
        "You write short polished follow-up messages for business networking. "
        "Return ONLY the message body (1-3 short sentences), no greetings, no quotes."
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


# ============== APPOINTMENTS ==============
@api_router.post("/appointments", response_model=Appointment)
async def create_appointment(payload: AppointmentCreate, current=Depends(get_current)):
    user, ws = current
    a = Appointment(workspace_id=ws['id'], owner_user_id=user['id'], **payload.dict(exclude_none=True))
    await db.appointments.insert_one(a.dict())
    return a


@api_router.get("/appointments", response_model=List[Appointment])
async def list_appointments(current=Depends(get_current)):
    _, ws = current
    docs = await db.appointments.find({"workspace_id": ws['id']}, {"_id": 0}).sort("start_at", 1).to_list(500)
    return [Appointment(**d) for d in docs]


@api_router.delete("/appointments/{aid}")
async def del_appointment(aid: str, current=Depends(get_current)):
    _, ws = current
    await db.appointments.delete_one({"id": aid, "workspace_id": ws['id']})
    return {"ok": True}


@api_router.post("/voice/parse-appointment")
async def parse_appointment(payload: ParseVoiceReq, current=Depends(get_current)):
    user, ws = current
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M')
    sys = (
        "You parse a short transcript into a structured appointment. "
        f"Today is {today} UTC. Output ONLY JSON: "
        "{has_appointment: bool, title: string, start_at: ISO8601, end_at: ISO8601|null, "
        "location: string, agenda: string, type: 'meeting'|'follow-up'|'call'}."
        " If no date/time is mentioned, set has_appointment=false."
    )
    chat = llm_chat(sys)
    try:
        resp = await chat.send_message(UserMessage(text=payload.transcript))
        data = parse_json_loose(resp if isinstance(resp, str) else str(resp))
    except Exception as e:
        raise HTTPException(502, f"Parse failed: {e}")
    if not data.get("has_appointment") or not data.get("start_at"):
        return {"has_appointment": False, "raw": data}
    a = Appointment(
        workspace_id=ws['id'],
        owner_user_id=user['id'],
        contact_id=payload.contact_id,
        title=str(data.get("title") or data.get("agenda") or "Meeting"),
        start_at=str(data["start_at"]),
        end_at=data.get("end_at"),
        location=str(data.get("location") or ""),
        notes=str(data.get("agenda") or ""),
        source="voice",
    )
    await db.appointments.insert_one(a.dict())
    return {"has_appointment": True, "appointment": a.dict()}


# ============== CAMPAIGNS ==============
@api_router.post("/campaigns", response_model=Campaign)
async def create_campaign(payload: CampaignCreate, current=Depends(get_current)):
    _, ws = current
    c = Campaign(workspace_id=ws['id'], **payload.dict())
    await db.campaigns.insert_one(c.dict())
    return c


@api_router.get("/campaigns", response_model=List[Campaign])
async def list_campaigns(current=Depends(get_current)):
    _, ws = current
    docs = await db.campaigns.find({"workspace_id": ws['id']}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [Campaign(**d) for d in docs]


# ============== VOICE NOTES ==============
@api_router.post("/voice-notes", response_model=VoiceNote)
async def create_voice_note(payload: VoiceNoteCreate, current=Depends(get_current)):
    user, ws = current
    v = VoiceNote(workspace_id=ws['id'], owner_user_id=user['id'], **payload.dict(exclude_none=True))
    await db.voice_notes.insert_one(v.dict())
    return v


@api_router.get("/voice-notes", response_model=List[VoiceNote])
async def list_voice_notes(current=Depends(get_current)):
    _, ws = current
    docs = await db.voice_notes.find({"workspace_id": ws['id']}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [VoiceNote(**d) for d in docs]


@api_router.post("/transcribe")
async def transcribe(file: UploadFile = File(...), language: Optional[str] = None,
                     _=Depends(get_current)):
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
async def stats(current=Depends(get_current)):
    _, ws = current
    f = {"workspace_id": ws['id']}
    contacts = await db.contacts.count_documents(f)
    pending = await db.followups.count_documents({**f, "status": "pending"})
    done = await db.followups.count_documents({**f, "status": "done"})
    campaigns = await db.campaigns.count_documents(f)
    hot = await db.contacts.count_documents({**f, "lead_status": "hot"})
    warm = await db.contacts.count_documents({**f, "lead_status": "warm"})
    cold = await db.contacts.count_documents({**f, "lead_status": "cold"})
    appointments = await db.appointments.count_documents(f)
    return {
        "contacts": contacts, "pending_followups": pending, "completed_followups": done,
        "campaigns": campaigns, "hot": hot, "warm": warm, "cold": cold,
        "appointments": appointments,
    }


@api_router.get("/")
async def root():
    return {"service": "Grid AI", "status": "ok"}


# ============== SCHEDULED JOBS ==============
async def job_followup_reminders():
    """Notify owner when a pending followup is due within 1 hour or already overdue."""
    now = datetime.now(timezone.utc)
    soon = now + timedelta(hours=1)
    docs = await db.followups.find({"status": "pending"}, {"_id": 0}).to_list(2000)
    for f in docs:
        try:
            due = datetime.fromisoformat(f['due_at'])
        except Exception:
            continue
        if due > soon:
            continue
        # Already nudged?
        if f.get('reminder_sent_at'):
            continue
        try:
            await send_push(
                recipients=[f['owner_user_id']],
                data={
                    "title": "Follow-up due" if due > now else "Overdue follow-up",
                    "message": f"{f['contact_name']}{(' (' + (f.get('contact_company') or '') + ')') if f.get('contact_company') else ''}",
                    "action_url": f"/contact/{f['contact_id']}",
                },
                idempotency_key=f"fu-reminder-{f['id']}",
            )
            await db.followups.update_one({"id": f['id']}, {"$set": {"reminder_sent_at": now.isoformat()}})
        except Exception as e:
            logger.warning(f"Push (fu reminder) skipped: {e}")


async def job_appointment_reminders():
    """Notify owner 30 minutes before an appointment starts."""
    now = datetime.now(timezone.utc)
    cutoff = now + timedelta(minutes=30)
    docs = await db.appointments.find({}, {"_id": 0}).to_list(2000)
    for a in docs:
        try:
            start = datetime.fromisoformat(a['start_at'])
        except Exception:
            continue
        if start < now or start > cutoff:
            continue
        if a.get('reminder_sent_at'):
            continue
        try:
            await send_push(
                recipients=[a['owner_user_id']],
                data={
                    "title": "Upcoming appointment",
                    "message": f"{a['title']} in 30 min{(' · ' + a['location']) if a.get('location') else ''}",
                    "action_url": "/calendar",
                },
                idempotency_key=f"appt-reminder-{a['id']}",
            )
            await db.appointments.update_one({"id": a['id']}, {"$set": {"reminder_sent_at": now.isoformat()}})
        except Exception as e:
            logger.warning(f"Push (appt reminder) skipped: {e}")


async def job_daily_digest():
    """At 9am UTC, send each user a digest of today's follow-ups."""
    users = await db.users.find({}, {"_id": 0, "id": 1, "workspace_id": 1, "name": 1}).to_list(2000)
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(days=1)
    for u in users:
        try:
            count = await db.followups.count_documents({
                "owner_user_id": u['id'],
                "status": "pending",
                "due_at": {"$gte": today_start.isoformat(), "$lt": today_end.isoformat()},
            })
            if count == 0:
                continue
            await send_push(
                recipients=[u['id']],
                data={
                    "title": f"Good morning, {(u.get('name') or '').split(' ')[0]}",
                    "message": f"You have {count} follow-up{'s' if count != 1 else ''} today",
                    "action_url": "/(tabs)/followups",
                },
                idempotency_key=f"digest-{u['id']}-{today_start.date().isoformat()}",
            )
        except Exception as e:
            logger.warning(f"Push (digest) skipped: {e}")


@app.on_event("startup")
async def start_scheduler():
    if not scheduler.running:
        scheduler.add_job(job_followup_reminders, IntervalTrigger(minutes=5), id="followup-reminders", replace_existing=True)
        scheduler.add_job(job_appointment_reminders, IntervalTrigger(minutes=5), id="appt-reminders", replace_existing=True)
        scheduler.add_job(job_daily_digest, CronTrigger(hour=9, minute=0), id="daily-digest", replace_existing=True)
        scheduler.start()
        logger.info("Scheduler started: followup+appt reminders every 5min, daily digest 9am UTC")


app.include_router(api_router)
app.add_middleware(
    CORSMiddleware, allow_credentials=True, allow_origins=["*"],
    allow_methods=["*"], allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    if scheduler.running:
        scheduler.shutdown(wait=False)
    await _push_client.aclose()
    client.close()
