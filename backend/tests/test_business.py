import os
from pathlib import Path
from uuid import uuid4
from contextlib import contextmanager

import psycopg
import pytest
from dotenv import load_dotenv
from psycopg.types.json import Jsonb

from backend.app.analytics import model
from backend.app.preview import sample
from backend.app.voice import Interpretation, decision, missing, parse, product_price_is_quantity

load_dotenv(Path(__file__).resolve().parents[2] / ".env.migrations")


@contextmanager
def integration_db():
    try:
        conn = psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=7)
    except psycopg.OperationalError:
        pytest.fail("Could not reach the configured Supabase database.", pytrace=False)
    with conn:
        yield conn


@pytest.mark.parametrize("command", [
    "Sold 10 kg of rice at ₹50 per kg",
    "আজ দশ কেজি চাল বিক্রি করেছি, প্রতি কেজি পঞ্চাশ টাকা।",
    "दस किलो चावल पचास रुपये प्रति किलो बेचा।",
])
def test_sale_clarifies_payout_and_preserves_items(command):
    products = sample()["products"]
    intent = parse(command, products)
    assert intent.intent == "sale"
    assert intent.product_id == "rice"
    assert intent.quantity == 10
    assert intent.unit_price == 50
    assert missing(intent) == "payment"
    ready = parse("নগদ", products, intent)
    assert ready.quantity == 10 and ready.unit_price == 50
    assert ready.payment == "cash" and not missing(ready)
    assert decision("হ্যাঁ।") is True
    assert decision("नहीं।") is False


def test_product_reorder_level_is_distinct_from_opening_stock():
    command = ("एक काम करना है, मैचबॉक्स 100 पीसेस का, इच जो मैचेस बॉक्स है उसका कॉस्ट होगा एक रुपये, "
               "और उसका सेलिंग प्राइस होगा दो रुपये, और उसका रिकॉर्डर लेवल है उसका है 20, 20 है।")
    product = parse(command, [], Interpretation(intent="product"))
    assert (product.quantity, product.unit, product.threshold) == (100, "pc", 20)
    assert parse("reorder level zero", [], product).threshold == 0
    assert parse("রিঅর্ডার লেভেল ১২", [], product).threshold == 12
    assert parse("matchboxes", [], product).threshold == 20


def test_projection_delays_customer_credit_until_the_due_date():
    data = sample()
    forecast = model(data, 10000)["forecast"]
    assert forecast["closing"] - forecast["scenario_closing"] == 10000
    assert forecast["scenario_minimum"] < 0
    balances_before = [item.copy() for item in data["balances"]]
    dashboard = model(data)
    assert data["balances"] == balances_before
    assert dashboard["metrics"]["credit"] == 2550
    assert dashboard["metrics"]["cash"] == data["cash"]
    assert any(p["low"] for p in dashboard["products"])


def test_payment_follow_up_keeps_the_original_sale():
    products = sample()["products"]
    draft = parse("Sold 10 kg of rice at ₹50 per kg", products)
    for answer in ("মগধ।", "আমি Nabad-এ টাকা পেয়েছি।", "cash or UPI"):
        unresolved = parse(answer, products, draft)
        assert unresolved == draft
    ready = parse("আমি নগদে টাকা পেয়েছি।", products, draft)
    assert ready.payment == "cash"
    assert ready.product_id == draft.product_id and ready.quantity == draft.quantity


def test_bengali_product_prices_distinguish_rupees_from_stock_units():
    draft = Interpretation(intent="product", label="চিনি")
    assert parse("অ্যাড করো মসুর ডাল", []).label == "মসুর ডাল"
    draft = parse("পঁচিশ কেজি", [], draft)
    assert draft.quantity == 25 and draft.unit == "kg"
    bad_price = "একক প্রাইস হলো পঁচিশ কেজি।"
    assert product_price_is_quantity(bad_price) and parse(bad_price, [], draft) == draft
    cost = parse("পার কস্ট হলো প্রতি কেজি পঞ্চাশ টাকা।", [], draft)
    assert cost.unit_cost == 50 and missing(cost) == "unit_price"
    complete = parse("সেলিং প্রাইস হলো আশি টাকা প্রতি কেজি।", [], cost)
    assert complete.unit_price == 80 and not missing(complete)
    assert parse("কেনার দাম ৫০ টাকা, বিক্রির দাম ৮০ টাকা", [], draft) == complete
    assert parse("পার কস্ট হলো পঁয়তাল্লিশ টাকা", [], draft).unit_cost == 45
    assert missing(parse("বিক্রির দাম ৮০ টাকা", [], draft)) == "unit_cost"


def test_product_cost_accepts_a_short_answer_in_a_different_language():
    draft = Interpretation(intent="product", label="Sugar", quantity=20, unit="kg")
    for answer in ("पच्चीस।", "पच्चीस रुपये।", "পঁচিশ।", "₹২৫", "twenty-five", "pachis"):
        updated = parse(answer, [], draft)
        assert updated.unit_cost == 25 and missing(updated) == "unit_price"
        assert updated.label == "Sugar" and updated.quantity == 20


def test_grocery_names_match_saved_products_across_languages_without_custom_aliases():
    products = [
        {"id":"rice", "name":"Chawal", "aliases":[]},
        {"id":"sugar", "name":"Chini", "aliases":[]},
    ]
    for phrase in ("rice", "চালের কত স্টক আছে?", "chaal koto ache?", "चावल कितना बचा है?"):
        result = parse(phrase, products)
        assert result.intent == "inventory" and result.product_id == "rice"
    for phrase in ("sugar", "চিনি", "चीनी कितनी बची है?", "cheeni kitni bachi hai?"):
        result = parse(phrase, products)
        assert result.intent == "inventory" and result.product_id == "sugar"

    draft = parse("I sold 2 kg at ₹50 per kg in cash", products)
    assert missing(draft) == "product_id"
    ready = parse("rice", products, draft)
    assert ready.product_id == "rice" and ready.quantity == 2 and ready.unit_price == 50 and ready.payment == "cash"
    roman = parse("2 kilo chini bechi at 50 rupaye per kilo nakad", products)
    assert not missing(roman) and roman.product_id == "sugar" and roman.quantity == 2 and roman.unit_price == 50


def test_similar_product_names_need_a_choice_and_keep_explicit_variants():
    products = [
        {"id":"basmati", "name":"Basmati Rice"},
        {"id":"sona", "name":"Sona Masuri Rice"},
        {"id":"sugar", "name":"White Sugar 1 kg"},
    ]
    assert missing(parse("চাল", products)) == "product_id"
    assert parse("বাড়িতে বাসমতি চাল কত আছে?", products).product_id == "basmati"
    assert missing(parse("Do I have brown sugar? Check stock", products)) == "product_id"
    assert missing(parse("Sold rice and sugar", products)) == "product_id"
    draft = parse("I sold something", products)
    ready = parse("White Sugar 1 kg", products, draft)
    assert ready.product_id == "sugar" and missing(ready) == "quantity"


@pytest.mark.skipif(not os.getenv("DATABASE_URL"), reason="Requires the Supabase migration connection")
def test_supabase_confirmation_is_atomic_idempotent_and_isolated():
    with integration_db() as db:
        try:
            owner, outsider, legacy_shop = uuid4(), uuid4(), uuid4()
            db.execute("insert into auth.users(id) values (%s),(%s)", (owner, outsider))
            db.execute(
                "insert into udyam_private.shops(id,owner_id,name,opening_cash,is_demo) values (%s,%s,'Old practice shop',3500,true)",
                (legacy_shop,owner),
            )
            db.execute("set local role authenticated")

            def login(user):
                db.execute("select set_config('request.jwt.claim.sub',%s,true)", (str(user),))

            def dashboard():
                return db.execute("select public.uv_snapshot()").fetchone()[0]

            def propose(key, action):
                return db.execute("select public.uv_prepare(%s,%s)", (key,Jsonb(action))).fetchone()[0]

            def resolve(action, confirm=True):
                return db.execute("select public.uv_resolve(%s,%s)", (action,confirm)).fetchone()[0]

            login(owner)
            assert dashboard() is None
            with pytest.raises(psycopg.errors.InsufficientPrivilege), db.transaction():
                db.execute("select public.uv_snapshot(%s)",(legacy_shop,))
            with pytest.raises(psycopg.errors.InvalidParameterValue), db.transaction():
                db.execute("select public.uv_workspace('Practice shop',3500,true)")

            shop = db.execute("select public.uv_workspace('Integration shop',3500,false)").fetchone()[0]
            empty = dashboard()
            assert not empty["products"] and not empty["entries"] and not empty["balances"]
            product = propose(uuid4(),dict(kind="product",label="Rice",unit="kg",quantity=35,
                unit_price=50,unit_cost=37,threshold=10))
            resolve(product["id"])
            before = dashboard()
            rice = next(p for p in before["products"] if p["name"] == "Rice")
            fields = dict(kind="sale",product_id=rice["id"],quantity=10,unit_price=50,payment="cash",unit="kg")
            key = uuid4()
            proposed = propose(key,fields)
            stale = propose(uuid4(),{**fields,"quantity":30})
            assert proposed == propose(key,fields)
            assert dashboard()["cash"] == before["cash"]
            assert proposed["summary"]["amount"] == 500
            action_id = proposed["id"]

            login(outsider)
            assert dashboard() is None
            with pytest.raises(psycopg.errors.InsufficientPrivilege), db.transaction():
                resolve(action_id)
            with pytest.raises(psycopg.errors.InsufficientPrivilege), db.transaction():
                db.execute("select * from udyam_private.products")

            login(owner)
            completed = resolve(action_id)
            assert completed == resolve(action_id)
            assert completed["status"] == "confirmed"
            after = dashboard()
            assert after["cash"] == before["cash"] + 500
            assert next(p["stock"] for p in after["products"] if p["id"]==rice["id"]) == 25
            assert sum(e["action_id"]==action_id for e in after["entries"]) == 1

            entry_id = next(e["id"] for e in after["entries"] if e["action_id"] == action_id)
            db.execute("select public.uv_edit_record('product', %s, 'Fresh delivery', p_price=>55)", (rice["id"],))
            db.execute("select public.uv_edit_record('transaction', %s, 'Counter sale')", (entry_id,))
            after = dashboard()
            assert next(p for p in after["products"] if p["id"] == rice["id"])["price"] == 55
            assert next(e for e in after["entries"] if e["id"] == entry_id)["note"] == "Counter sale"
            assert after["cash"] == before["cash"] + 500
            login(outsider)
            with pytest.raises(psycopg.errors.InsufficientPrivilege), db.transaction():
                db.execute("select public.uv_edit_record('transaction', %s, 'Other shop')", (entry_id,))
            login(owner)

            with pytest.raises(psycopg.errors.InvalidParameterValue), db.transaction():
                resolve(stale["id"])
            assert dashboard() == after

            credit = propose(uuid4(),dict(kind="credit",party="New Customer",amount=300))
            resolve(credit["id"])
            assert dashboard()["cash"] == after["cash"]
            balance_id = next(b["id"] for b in dashboard()["balances"] if b["party"]=="New Customer")
            db.execute("select public.uv_edit_record('credit', %s, 'Pay on Monday')", (balance_id,))
            assert next(b for b in dashboard()["balances"] if b["id"]==balance_id)["note"] == "Pay on Monday"
            payment = propose(uuid4(),dict(kind="collect",party="new customer",amount=150,payment="upi"))
            resolve(payment["id"])
            assert dashboard()["cash"] == after["cash"] + 150
            assert next(b["outstanding"] for b in dashboard()["balances"] if b["party"]=="New Customer") == 150

            cancel = propose(uuid4(),dict(kind="expense",label="Test expense",amount=50,payment="cash"))
            assert resolve(cancel["id"],False)["status"] == "cancelled"
            assert resolve(cancel["id"])["status"] == "cancelled"
            assert dashboard()["cash"] == after["cash"] + 150

            again = db.execute("select public.uv_workspace('Integration shop',0,false)").fetchone()[0]
            assert again == shop
            assert dashboard()["cash"] == after["cash"] + 150
            with pytest.raises(psycopg.errors.InsufficientPrivilege), db.transaction():
                db.execute("select public.uv_resolve(%s,true,%s)",(action_id,legacy_shop))
            pending = propose(uuid4(), fields)
            login(outsider)
            with pytest.raises(psycopg.errors.InsufficientPrivilege), db.transaction():
                db.execute("select public.uv_remove_product(%s,%s)", (after["shop"]["id"], rice["id"]))
            login(owner)
            before_removal = dashboard()
            for _ in range(2):
                db.execute("select public.uv_remove_product(%s,%s)", (before_removal["shop"]["id"], rice["id"]))
            removed = dashboard()
            assert not removed["products"]
            for key in ("entries", "cash", "balances", "daily"):
                assert removed[key] == before_removal[key]
            with pytest.raises(psycopg.errors.InvalidParameterValue), db.transaction():
                resolve(pending["id"])
            replacement = propose(uuid4(), dict(
                kind="product", label="Rice", unit="kg", quantity=1, unit_price=50, unit_cost=37, threshold=0))
            resolve(replacement["id"])
            assert dashboard()["products"][0]["id"] != rice["id"]
        finally:
            db.rollback()

