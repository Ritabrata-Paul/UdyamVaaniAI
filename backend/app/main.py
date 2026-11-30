import base64
import json
import os
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID, uuid4

import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from . import catalog, voice
from .analytics import model
from .preview import sample

load_dotenv(Path(__file__).resolve().parents[2] / ".env")
SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
SARVAM = os.getenv("SARVAM_API_KEY", "")
OPENAI = os.getenv("OPENAI_API_KEY", "").strip()
BHASHINI = os.getenv("BHASHINI_INFERENCE_KEY", "")
BHASHINI_TTS = json.loads(os.getenv("BHASHINI_TTS_SERVICES") or "{}")
bearer = HTTPBearer(auto_error=False)


@asynccontextmanager
async def lifespan(app):
    async with httpx.AsyncClient(timeout=18) as client:
        app.state.http = client
        yield


app = FastAPI(title="UdyamVaani AI", version="1.0", lifespan=lifespan, openapi_url="/openapi.json")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(","),
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Udyam-Shop"],
)


def lang(code):
    key = voice.supported_language(code)
    if key is None:
        raise HTTPException(422, "Choose a supported language.")
    return key


def headers(token):
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise HTTPException(503, "Supabase is not configured.")
    return {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {token}"}


async def required(creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    if creds is None:
        raise HTTPException(401, "Sign in to continue.")
    return creds.credentials


Token = Annotated[str, Depends(required)]


async def rpc(request, token, method, **payload):
    try:
        r = await request.app.state.http.post(f"{SUPABASE_URL}/rest/v1/rpc/uv_{method}", json=payload, headers=headers(token))
    except httpx.RequestError:
        raise HTTPException(503, "The shop database is temporarily unavailable.") from None
    if r.is_error:
        error = r.json() if "json" in r.headers.get("content-type", "") else {}
        code = error.get("code")
        if code in ("22023", "23505", "23514", "22P02", "22003", "22007"):
            raise HTTPException(409 if code == "23505" else 422, error.get("message", "Check the transaction details."))
        if r.status_code in (401, 403) or code == "42501":
            raise HTTPException(r.status_code if r.status_code in (401, 403) else 403, "This shop or action is unavailable for your account.")
        raise HTTPException(502, "The shop database could not complete this request.")
    return r.json()


def selected_shop(request):
    raw = request.headers.get("X-Udyam-Shop")
    if not raw:
        return None
    try:
        return str(UUID(raw))
    except ValueError:
        raise HTTPException(422,"Choose a valid shop.") from None


async def snapshot(request, token, shop=None):
    return await rpc(request, token, "snapshot",p_shop=shop or selected_shop(request))


async def identity(request, token):
    try:
        r = await request.app.state.http.get(f"{SUPABASE_URL}/auth/v1/user", headers=headers(token))
    except httpx.RequestError:
        raise HTTPException(503, "Sign-in verification is temporarily unavailable.") from None
    if r.is_error:
        raise HTTPException(401, "Sign in to continue.")
    if r.json().get("app_metadata", {}).get("udyamvaani_demo") is True:
        raise HTTPException(403, "Use browser speech on the demo page.")


class Shop(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1,max_length=80)
    cash: Decimal = Field(0,ge=0,le=9999999999,decimal_places=2)


class Rename(BaseModel):
    name: str = Field(min_length=1,max_length=80)


class RecordEdit(BaseModel):
    note: str = Field("", max_length=500)
    name: str | None = Field(None, min_length=1, max_length=100)
    cost: Decimal | None = Field(None, ge=0, le=100000000, decimal_places=4)
    price: Decimal | None = Field(None, ge=0, le=100000000, decimal_places=2)
    threshold: Decimal | None = Field(None, ge=0, le=100000000, decimal_places=3)


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid",str_strip_whitespace=True)
    kind: voice.Kind
    product_id: UUID | None = None
    quantity: Decimal | None = Field(None,ge=0,le=100000000,decimal_places=3)
    unit: Literal["kg","g","L","ml","pc","pack","box"] | None = None
    unit_price: Decimal | None = Field(None,ge=0,le=100000000,decimal_places=2)
    unit_cost: Decimal | None = Field(None,ge=0,le=100000000,decimal_places=4)
    threshold: Decimal | None = Field(None,ge=0,le=100000000,decimal_places=3)
    amount: Decimal | None = Field(None,gt=0,le=9999999999,decimal_places=2)
    party: str | None = Field(None,max_length=100)
    label: str | None = Field(None,max_length=100)
    payment: Literal["cash","upi","credit"] | None = None
    due_on: date | None = None
    aliases: list[Annotated[str, Field(max_length=80)]] = Field(default_factory=list,max_length=20)
    lead_days: int | None = Field(None,ge=1,le=90)


class Proposal(BaseModel):
    request_id: UUID = Field(default_factory=uuid4)
    action: Action


class WhatIf(BaseModel):
    amount: Decimal = Field(ge=0,le=9999999999,decimal_places=2)
    days: int = Field(7,ge=1,le=30)


class Utterance(BaseModel):
    text: str = Field(min_length=1,max_length=1000)
    language: str = "en"
    auto_language: bool = False
    product_choice: str | None = Field(None,min_length=1,max_length=80)
    translated_audio: bool = False
    draft: voice.Interpretation | None = None
    pending_id: UUID | None = None
    request_id: UUID = Field(default_factory=uuid4)


class Speech(BaseModel):
    text: str = Field(min_length=1,max_length=1000)
    language: str = "en"


API = "/api/v1"


@app.get(API + "/health")
async def health():
    tts = (voice.SARVAM_TTS if SARVAM else set()) | (set(BHASHINI_TTS) if BHASHINI else set())
    if OPENAI:
        tts.update(voice.OPENAI_TTS)
    return {"status": "ok", "cloud_asr": bool(SARVAM or OPENAI), "cloud_translation": bool(SARVAM),
            "cloud_tts_languages": sorted(tts),
            "intent_fallback_provider": "openai" if OPENAI else None}


@app.get(API + "/demo")
async def demo_dashboard():
    return model(sample())


@app.get(API + "/demo/session")
async def demo_session(request: Request, token: Token):
    role = await rpc(request, token, "demo_role")
    if role is None:
        raise HTTPException(403, "Use a demo account to sign in here.")
    return {"role": role}


@app.get(API + "/demo/admin")
async def demo_admin(request: Request, token: Token):
    accounts = await rpc(request, token, "demo_admin_accounts")
    data = sample()
    return {
        "accounts": accounts,
        "shop": data["shop"]["name"],
        "products": len(data["products"]),
        "transactions": len(data["entries"]),
    }

@app.get(API + "/business/dashboard")
async def dashboard(request: Request, token: Token):
    data = await snapshot(request, token)
    return model(data) if data else None


@app.post(API + "/business")
async def create_shop(body: Shop, request: Request, token: Token):
    created = await rpc(request, token, "workspace",p_name=body.name,p_cash=str(body.cash),p_demo=False)
    return model(await snapshot(request, token,created["id"]))


@app.patch(API + "/business")
async def rename(body: Rename, request: Request, token: Token):
    return await rpc(request, token, "rename",p_name=body.name,p_shop=selected_shop(request))


@app.post(API + "/agent/actions")
async def prepare(body: Proposal, request: Request, token: Token):
    result = await rpc(request, token, "prepare",p_request=str(body.request_id),p_shop=selected_shop(request),
                       p_payload=body.action.model_dump(mode="json",exclude_none=True))
    if body.action.kind == "product":
        details = body.action.model_dump(include={"unit_cost", "threshold", "lead_days", "aliases"}, exclude_none=True)
        result["summary"].update(details)
    return {**result, "input": body.action}


@app.delete(API + "/business/products/{product_id}")
async def remove_product(product_id: UUID, request: Request, token: Token):
    return await rpc(request, token, "remove_product", p_shop=selected_shop(request), p_id=str(product_id))


@app.patch(API + "/business/records/{kind}/{record_id}")
async def edit_record(kind: Literal["product", "transaction", "credit"], record_id: UUID, body: RecordEdit, request: Request, token: Token):
    return await rpc(request, token, "edit_record", p_kind=kind, p_id=str(record_id), p_shop=selected_shop(request),
                     **{f"p_{key}": value for key, value in body.model_dump(mode="json").items()})


@app.post(API + "/agent/actions/{action_id}/{choice}")
async def resolve(action_id: UUID, choice: Literal["confirm","cancel"], request: Request, token: Token):
    return await rpc(request, token, "resolve",p_id=str(action_id),p_confirm=choice=="confirm",p_shop=selected_shop(request))


@app.post(API + "/simulation/business")
async def simulate(body: WhatIf, request: Request, token: Token):
    data = await snapshot(request, token)
    if not data:
        raise HTTPException(404,"Set up your shop first.")
    return model(data,body.amount,body.days)["forecast"]


@app.post(API + "/demo/simulation")
async def demo_simulation(body: WhatIf):
    return model(sample(),body.amount,body.days)["forecast"]


QUESTIONS = {
    "product_id": ("Which product do you mean?", "কোন পণ্যটি?", "कौन सा सामान?"),
    "quantity": ("How many units?", "কত পরিমাণ?", "कितनी मात्रा?"),
    "unit_price": ("What was the price per unit?", "প্রতি এককের দাম কত?", "प्रति इकाई कीमत क्या थी?"),
    "payment": ("Was this cash, UPI, or on credit?", "নগদ, ইউপিআই, নাকি বাকিতে?", "नकद, यूपीआई, या उधार?"),
    "party": ("What is the customer or supplier name?", "গ্রাহক বা সরবরাহকারীর নাম কী?", "ग्राहक या सप्लायर का नाम क्या है?"),
    "label": ("What was the expense for?", "কীসের খরচ?", "खर्च किस लिए था?"),
    "amount": ("What amount in rupees?", "কত টাকা?", "कितने रुपये?"),
}
PRODUCT_QUESTIONS = {
    "label": ("What is the product name?", "পণ্যের নাম কী?", "उत्पाद का नाम क्या है?"),
    "quantity": ("How much stock are you starting with? Say the unit too.", "শুরুতে কত স্টক আছে? পরিমাণের সঙ্গে এককও বলুন।", "शुरू में कितना स्टॉक है? इकाई भी बताएं।"),
    "unit": ("What is the stock unit, for example kilos or pieces?", "স্টকের একক কী? যেমন কেজি বা পিস।", "स्टॉक की इकाई क्या है, जैसे किलो या पीस?"),
    "unit_cost": ("What do you pay per unit?", "প্রতি একক কিনতে কত টাকা লাগে?", "एक इकाई खरीदने की लागत कितनी है?"),
    "unit_price": ("What is the selling price per unit?", "প্রতি এককের বিক্রির দাম কত?", "एक इकाई की बिक्री कीमत कितनी है?"),
}
PRODUCT_PRICE_UNIT_QUESTIONS = {
    "unit_cost": ("Say the buying cost in rupees, for example ₹50 per kg.",
                  "কেনার দাম টাকায় বলুন, যেমন প্রতি কেজি ৫০ টাকা।",
                  "खरीद की कीमत रुपये में बताएं, जैसे 50 रुपये प्रति किलो।"),
    "unit_price": ("Say the selling price in rupees, for example ₹80 per kg.",
                   "বিক্রির দাম টাকায় বলুন, যেমন প্রতি কেজি ৮০ টাকা।",
                   "बिक्री की कीमत रुपये में बताएं, जैसे 80 रुपये प्रति किलो।"),
}
UNKNOWN = ("Try recording a sale, checking stock, or asking about cash flow.",
           "বিক্রি লিখুন, মজুত দেখুন, অথবা নগদ প্রবাহ সম্পর্কে জিজ্ঞাসা করুন।",
           "बिक्री दर्ज करें, स्टॉक पूछें या नकदी के बारे में पूछें।")
CONFIRMED = ("Saved to your shop records.", "দোকানের হিসাবে সংরক্ষণ করা হয়েছে।", "दुकान के रिकॉर्ड में दर्ज हो गया।")
CANCELLED = ("Action cancelled.", "বাতিল করা হয়েছে।", "कार्रवाई रद्द हुई।")


async def localize(request, code, message):
    if isinstance(message, tuple):
        if code in ("bn","hi"):
            return message[("en","bn","hi").index(code)]
        message = message[0]
    if code != "en" and getattr(request.state, "verified_shop", False):
        client = request.app.state.http
        if SARVAM:
            try:
                return await voice.translate(client, SARVAM, message, "en", code)
            except (httpx.HTTPError, ValueError, KeyError):
                pass
        if OPENAI:
            try:
                model_id = os.getenv("OPENAI_MODEL", "").strip() or "gpt-4.1-mini"
                return await voice.translate_reply(client, OPENAI, model_id, message, code)
            except (httpx.HTTPError, ValueError, TypeError, KeyError, IndexError):
                pass
    return message


def rupees(value):
    return f"₹{value:,.2f}".removesuffix(".00")


def todays_sales(business):
    sales = rupees(business["metrics"]["sales"])
    items = list(dict.fromkeys(entry["label"] for entry in business["entries"]
                               if entry["kind"] == "sale" and entry["occurred_on"] == business["today"]))
    if not items and not business["metrics"]["sales"]:
        return ("No sales have been recorded today.", "আজ কোনো বিক্রি রেকর্ড করা হয়নি।", "आज कोई बिक्री दर्ज नहीं हुई है।")
    recent = ", ".join(items[:5])
    return (
        f"Today's sales total {sales}." + (f" Recent items sold: {recent}." if recent else ""),
        f"আজকের মোট বিক্রি {sales}।" + (f" সম্প্রতি বিক্রি হয়েছে {recent}।" if recent else ""),
        f"आज की कुल बिक्री {sales} है।" + (f" हाल में बिके सामान: {recent}।" if recent else ""),
    )


def describe_action(summary, complete=False):
    label = summary["label"]
    amount = rupees(summary["amount"])
    quantity = summary["quantity"]
    unit = summary["unit"] or ""
    payment = summary["payment"]
    payment_words = {
        "cash": ("cash", "নগদ", "नकद"),
        "upi": ("UPI", "ইউপিআই", "यूपीआई"),
        "credit": ("on credit", "বাকিতে", "उधार"),
    }
    if complete:
        stock = summary["stock_after"]
        if stock is not None:
            return (f"Saved. {label} stock is now {stock:g} {unit}.",
                    f"সংরক্ষণ হয়েছে। {label} মজুতে এখন {stock:g} {unit} আছে।",
                    f"सेव हो गया। अब {label} का स्टॉक {stock:g} {unit} है।")
        return CONFIRMED
    if summary["kind"] == "product":
        cost = f"₹{summary['unit_cost']:,.4f}".rstrip("0").rstrip(".")
        price = rupees(summary["unit_price"])
        return (
            f"Add {label}, starting with {quantity:g} {unit}, buying at {cost} and selling at {price} per unit. Say confirm or cancel.",
            f"{label} যোগ হবে। শুরুর স্টক {quantity:g} {unit}, এককপ্রতি কেনা {cost}, বিক্রি {price}। নিশ্চিত করুন বা বাতিল বলুন।",
            f"{label} जोड़ें। शुरुआती स्टॉक {quantity:g} {unit}, प्रति इकाई लागत {cost}, बिक्री कीमत {price}। पुष्टि करें या रद्द कहें।",
        )
    if summary["kind"] in ("sale","purchase") and payment in payment_words:
        en, bn, hi = payment_words[payment]
        verb, bangla, hindi = ("Sale","বিক্রি","बिक्री") if summary["kind"]=="sale" else ("Purchase","কেনা","खरीद")
        return (
            f"{verb} of {quantity:g} {unit} of {label} for {amount}, paid {en}. Say confirm or cancel.",
            f"{quantity:g} {unit} {label} {bangla}, মোট {amount}, {bn}। নিশ্চিত করুন বা বাতিল বলুন।",
            f"{quantity:g} {unit} {label} की {hindi}, कुल {amount}, {hi}। पुष्टि करें या रद्द कहें।",
        )
    return (
        f"{label}, {amount}. Say confirm or cancel.",
        f"{label}, {amount}। নিশ্চিত করুন বা বাতিল বলুন।",
        f"{label}, {amount}। पुष्टि करें या रद्द कहें।",
    )


@app.post(API + "/voice/interpret")
async def interpret(body: Utterance, request: Request, token: Token):
    data = await snapshot(request, token)
    if not data:
        raise HTTPException(404,"Set up your shop first.")
    return await interpret_command(body,request,data,token)


@app.post(API + "/demo/voice/interpret")
async def demo_interpret(body: Utterance, request: Request):
    return await interpret_command(body,request,sample())


async def interpret_command(body: Utterance, request: Request, data: dict, token: str | None = None):
    code = lang(body.language)
    request.state.verified_shop = bool(token)
    text = body.text.strip()
    if body.auto_language and not body.translated_audio:
        code = voice.command_language(text, code)

    async def reply(kind, message, **details):
        return {"type": kind, "language": code, "message": await localize(request, code, message), **details}

    products = data["products"]

    async def ask_for_product(intent, matches):
        if not products:
            message = ("Your inventory is empty. Add a product before checking stock or recording a sale.",
                       "মজুতে কোনো পণ্য নেই। স্টক দেখতে বা বিক্রি লিখতে আগে একটি পণ্য যোগ করুন।",
                       "स्टॉक में कोई सामान नहीं है। बिक्री दर्ज करने या स्टॉक देखने से पहले सामान जोड़ें।")
        elif len(matches) > 1:
            message = ("More than one product matches. Choose the exact item from your inventory.",
                       "একাধিক পণ্য মিলেছে। মজুত থেকে সঠিক পণ্যটি বেছে নিন।",
                       "एक से ज़्यादा सामान मिले। अपने स्टॉक से सही सामान चुनें।")
        else:
            message = ("I couldn't match that to your inventory. Choose a saved product or open Inventory to add it.",
                       "মজুতে ওই পণ্যটি খুঁজে পাইনি। তালিকা থেকে বেছে নিন বা মজুতে যোগ করুন।",
                       "वह सामान स्टॉक में नहीं मिला। सूची से चुनें या स्टॉक में जोड़ें।")
        choices = [{"id":p["id"], "name":p["name"]} for p in (matches or products)[:8]]
        return await reply("clarify", message, field="product_id", draft=intent, product_choices=choices)

    if body.pending_id:
        if not token:
            raise HTTPException(403,"The demo is read-only.")
        choice = voice.decision(text)
        if choice is None and SARVAM and code != "en" and not body.translated_audio:
            try:
                choice = voice.decision(await voice.translate(request.app.state.http,SARVAM,text,code,"en"))
            except (httpx.HTTPError, ValueError, KeyError):
                pass
        if choice is None:
            return await reply("clarify", ("Say confirm or cancel, or use the buttons.","নিশ্চিত করুন বা বাতিল বলুন।","पुष्टि करें या रद्द कहें।"))
        action = await resolve(body.pending_id,"confirm" if choice else "cancel",request,token)
        message = describe_action(action["summary"],complete=True) if action["status"]=="confirmed" else CANCELLED
        return await reply("resolved", message, action=action)

    if body.draft and voice.decision(text) is False:
        return await reply("answer", CANCELLED)
    if body.product_choice:
        if (not body.draft or voice.missing(body.draft) != "product_id"
                or not any(p["id"] == body.product_choice for p in products)):
            raise HTTPException(422, "Choose a product from your inventory.")
        intent = body.draft.model_copy(update={"product_id":body.product_choice})
    else:
        intent = voice.parse(text,products,body.draft)
        if token and intent.intent in {"sale","purchase","stock"} and catalog.mentions_multiple_groceries(text):
            return await reply("answer", ("Please record one product at a time and give the quantity for that item.",
                                          "একবারে একটি পণ্য ও তার পরিমাণ বলুন।",
                                          "एक बार में एक सामान और उसकी मात्रा बताएं।"))
    if voice.missing(intent) == "product_id" and (token or intent.intent == "inventory"):
        matches = catalog.match_products(text, products)
        if not products or len(matches) > 1 or catalog.mentions_grocery(text):
            return await ask_for_product(intent, matches)
    client = request.app.state.http
    if token and code != "en" and not body.translated_audio and SARVAM and (
        intent.intent == "unknown" or (intent.intent != "product" and body.draft is not None and voice.missing(intent) is not None)
    ):
        try:
            translated = await voice.translate(client,SARVAM,text,code,"en")
            intent = voice.merge_intent(intent,voice.parse(translated,data["products"],body.draft))
        except (httpx.HTTPError, ValueError, KeyError):
            pass
    missing = voice.missing(intent)
    if intent.intent == "product":
        if (missing in PRODUCT_PRICE_UNIT_QUESTIONS and body.draft
                and voice.missing(body.draft) in PRODUCT_PRICE_UNIT_QUESTIONS
                and voice.product_price_is_quantity(text)):
            return await reply("clarify", PRODUCT_PRICE_UNIT_QUESTIONS[missing], field=missing, draft=intent)
        needs_extraction = missing is not None and (not body.draft or missing == voice.missing(body.draft))
    else:
        needs_extraction = (intent.intent == "unknown" or missing in ("product_id", "label", "party")
                            or (missing is not None and code != "en" and not body.translated_audio))
    if token and OPENAI and needs_extraction and not body.product_choice:
        model_id = os.getenv("OPENAI_MODEL", "").strip() or "gpt-4.1-mini"
        draft = intent if intent.intent == "product" else body.draft
        candidate = await voice.structured_intent(client, OPENAI, model_id, text, data["products"], draft)
        intent = voice.merge_intent(intent,candidate)
    if intent.product_id and not any(p["id"] == intent.product_id for p in data["products"]):
        intent.product_id = None
    if intent.intent in ("sale", "purchase") and intent.product_id and intent.unit_price is None:
        product = next(p for p in products if p["id"] == intent.product_id)
        saved_price = Decimal(str(product["price" if intent.intent == "sale" else "cost"])).quantize(Decimal("0.01"))
        if saved_price > 0:
            intent.unit_price = saved_price
    if not token and intent.intent in ("product","sale","purchase","stock","expense","credit","collect","pay_supplier"):
        return await reply("answer", "The demo is read-only. Open your shop to record a transaction.")
    field = voice.missing(intent)
    if field == "product_id":
        return await ask_for_product(intent, catalog.match_products(text, products))
    if field:
        questions = PRODUCT_QUESTIONS if intent.intent == "product" else QUESTIONS
        return await reply("clarify", questions[field], field=field, draft=intent)
    if intent.intent == "unknown":
        return await reply("answer", UNKNOWN)
    business = model(data)
    if intent.intent == "inventory":
        product = next(p for p in business["products"] if p["id"] == intent.product_id)
        amount = f"{product['stock']:g} {product['unit']}"
        message = (f"You have {amount} of {product['name']} in stock.",
                   f"মজুতে {product['name']} আছে {amount}।",
                   f"{product['name']} का स्टॉक {amount} है।")
    elif intent.intent == "profit":
        value = rupees(business["metrics"]["profit"])
        message = (f"Today's estimated profit is {value}.",f"আজকের আনুমানিক লাভ {value}।",f"आज का अनुमानित मुनाफा {value} है।")
    elif intent.intent == "sales_today":
        message = todays_sales(business)
    elif intent.intent == "purchase_history":
        rows = [entry for entry in business["entries"] if entry["kind"] == "purchase"][:5]
        items = ", ".join(f"{entry['label']} ({rupees(Decimal(str(entry['amount'])))})" for entry in rows)
        message = ((f"Recent purchases include {items}.", f"সাম্প্রতিক কেনাকাটা {items}।", f"हाल की खरीदारी में {items} हैं।")
                   if items else ("No purchases are recorded yet.", "এখনও কোনো কেনাকাটা লেখা হয়নি।", "अभी कोई खरीद दर्ज नहीं है।"))
    elif intent.intent == "credit_summary":
        receivable, payable = (rupees(business["metrics"][key]) for key in ("credit", "supplier"))
        message = (f"Customers owe you {receivable}. You owe suppliers {payable}.",
                   f"গ্রাহকদের কাছে পাবেন {receivable}। সরবরাহকারীদের দিতে হবে {payable}।",
                   f"ग्राहकों से {receivable} लेने हैं। सप्लायरों को {payable} देने हैं।")
    elif intent.intent == "summary":
        sales = rupees(business["metrics"]["sales"])
        cash = rupees(business["metrics"]["cash"])
        message = (f"Today's sales are {sales}. Available funds are {cash}.",
                   f"আজকের বিক্রি {sales}। হাতে আছে {cash}।",
                   f"आज की बिक्री {sales} है। उपलब्ध राशि {cash} है।")
    elif intent.intent == "cash_flow":
        f = business["forecast"]
        closing, minimum = rupees(f["closing"]), rupees(f["minimum"])
        message = (
            f"Over the next seven days, projected closing balance is {closing}. The lowest projected balance is {minimum}.",
            f"সাত দিন শেষে আনুমানিক জমা {closing}। সর্বনিম্ন হতে পারে {minimum}।",
            f"सात दिन बाद अनुमानित राशि {closing} है। इस दौरान सबसे कम राशि {minimum} हो सकती है।",
        )
    elif intent.intent == "reorder":
        products = [f"{p['reorder_quantity']} {p['unit']} of {p['name']}" for p in business["products"] if p["reorder_quantity"] > 0]
        message = "Consider reordering " + ", ".join(products[:5]) + "." if products else "No products currently need a reorder."
    elif intent.intent == "simulate":
        if not intent.amount or intent.amount <= 0 or intent.amount > 9999999999:
            raise HTTPException(422,"Enter a positive purchase amount.")
        f = model(data,intent.amount)["forecast"]
        message = f"After this purchase, projected seven-day closing balance changes from {rupees(f['closing'])} to {rupees(f['scenario_closing'])}."
    else:
        try:
            values = intent.model_dump(exclude={"intent"},exclude_none=True)
            if intent.intent == "product":
                action = Action(kind="product", label=intent.label, unit=intent.unit, quantity=intent.quantity,
                                unit_cost=intent.unit_cost, unit_price=intent.unit_price,
                                threshold=intent.threshold if intent.threshold is not None else 5, lead_days=3)
            else:
                values.pop("unit_cost", None)
                values.pop("threshold", None)
                if intent.intent == "credit":
                    values.pop("payment",None)
                action = Action(kind=intent.intent,**values)
        except ValidationError:
            raise HTTPException(422,"Check the quantity, price, and payment details.") from None
        result = await prepare(Proposal(request_id=body.request_id,action=action),request,token)
        message = describe_action(result["summary"],complete=result["status"]=="confirmed")
        return await reply("proposal", message, action=result)
    return await reply("answer", message)


@app.post(API + "/voice/transcribe")
async def transcribe(request: Request, token: Token, audio: UploadFile = File(), language: str = Form("en"),
                     context: Literal["payment", "product"] | None = Form(None),
                     catalog_terms: Annotated[list[str] | None, Form()] = None):
    auto = language.strip().lower() == "auto"
    code = None if auto else lang(language)
    if not (SARVAM or OPENAI):
        raise HTTPException(503,"Cloud transcription is not configured.")
    await identity(request,token)
    content = await audio.read(5*1024*1024+1)
    if not content or len(content)>5*1024*1024:
        raise HTTPException(413,"Record a shorter voice command.")
    client = request.app.state.http
    file = (audio.filename or "command.webm", content, audio.content_type or "audio/webm")
    grocery_terms = catalog.speech_terms(catalog_terms or [])
    if SARVAM:
        translated = not grocery_terms and context != "product" and (auto or code not in ("en", "bn", "hi"))
        form = {"model": "saaras:v4", "mode": "translate" if translated else "codemix",
                "language_code": "unknown" if auto else f"{code}-IN"}
        if context == "payment":
            terms = voice.PAYMENT_SPEECH_TERMS
            words = [word for group in terms.values() for word in group] if auto else terms.get(code, terms["en"])
            form["keyterms"] = json.dumps(words, ensure_ascii=False)
        elif grocery_terms:
            form["keyterms"] = json.dumps(grocery_terms, ensure_ascii=False)
        try:
            response = await client.post(f"{voice.SARVAM_URL}/speech-to-text", headers={"api-subscription-key": SARVAM},
                                         files={"file": file}, data=form)
            response.raise_for_status()
            result = response.json()
            text = result["transcript"]
            if isinstance(text, str) and text.strip():
                transcript = {"text": text, "translated": translated}
                if auto:
                    transcript["detected_language"] = voice.supported_language(result.get("language_code"))
                return transcript
        except (httpx.HTTPError, ValueError, TypeError, KeyError):
            pass
    if OPENAI:
        try:
            text, detected = await voice.openai_transcription(client, OPENAI, file, code, context == "payment", grocery_terms)
            if isinstance(text, str) and text.strip():
                transcript = {"text": text, "translated": False}
                if auto:
                    transcript["detected_language"] = detected
                return transcript
        except (httpx.HTTPError, ValueError, TypeError, KeyError):
            pass
    raise HTTPException(502, "Speech transcription could not complete. Try again or enter the command.")


@app.post(API + "/voice/respond")
async def speak(body: Speech, request: Request, token: Token):
    code = lang(body.language)
    await identity(request,token)
    client = request.app.state.http
    sarvam = SARVAM and code in voice.SARVAM_TTS
    bhashini = BHASHINI and code in BHASHINI_TTS
    openai = OPENAI and code in voice.OPENAI_TTS
    if sarvam:
        try:
            r = await client.post(f"{voice.SARVAM_URL}/text-to-speech",headers={"api-subscription-key":SARVAM},
                                  json={"text":body.text,"language_code":f"{code}-IN","model":"bulbul:v3","speaker":"shubh"})
            r.raise_for_status()
            audio = base64.b64decode(r.json()["audios"][0], validate=True)
            if audio:
                return Response(audio, media_type="audio/wav")
        except (httpx.HTTPError, ValueError, TypeError, KeyError, IndexError):
            pass
    if bhashini:
        try:
            source_language = "or" if code == "od" else code
            r = await client.post("https://dhruva-api.bhashini.gov.in/services/inference/pipeline",headers={"Authorization":BHASHINI},json={
                "pipelineTasks":[{"taskType":"tts","config":{"language":{"sourceLanguage":source_language},"serviceId":BHASHINI_TTS[code],"gender":"female"}}],
                "inputData":{"input":[{"source":body.text}],"audio":[]},
            })
            r.raise_for_status()
            audio = base64.b64decode(r.json()["pipelineResponse"][0]["audio"][0]["audioContent"], validate=True)
            if audio:
                return Response(audio, media_type="audio/wav")
        except (httpx.HTTPError, ValueError, TypeError, KeyError, IndexError):
            pass
    if openai:
        try:
            audio = await voice.openai_speech(client, OPENAI, body.text, code)
            return Response(audio, media_type="audio/mpeg")
        except (httpx.HTTPError, ValueError):
            pass
    if sarvam or bhashini or openai:
        raise HTTPException(502, "The voice provider could not generate audio.")
    raise HTTPException(503, "Cloud audio is unavailable for this language.")

