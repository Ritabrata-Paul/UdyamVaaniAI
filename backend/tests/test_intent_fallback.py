import asyncio
import json

import httpx

from backend.app import main
from backend.app.preview import sample


def test_product_proposal_uses_spoken_reorder_level(monkeypatch):
    async def snapshot(request, token):
        return sample()

    async def prepare(proposal, request, token):
        summary = proposal.action.model_dump()
        summary["amount"] = 0
        return {"status": "pending", "summary": summary}

    monkeypatch.setattr(main, "snapshot", snapshot)
    monkeypatch.setattr(main, "prepare", prepare)

    async def exercise():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as client:
            monkeypatch.setattr(main.app.state, "http", client, raising=False)
            draft = {"intent": "product", "label": "Matchboxes", "quantity": 100, "unit": "pc", "unit_cost": 1}
            for command, expected in [("2, reorder level 20", 20), ("2, reorder level 0", 0), ("2", 5)]:
                response = await client.post("/api/v1/voice/interpret", headers={"Authorization": "Bearer test"},
                                             json={"text": command, "draft": draft})
                assert response.status_code == 200
                summary = response.json()["action"]["summary"]
                assert float(summary["threshold"]) == expected
                assert float(summary["quantity"]) == 100

    asyncio.run(exercise())


def test_openai_is_used_for_unknown_intent_and_can_fail_safely(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-openrouter")
    monkeypatch.setattr(main, "OPENAI", "test-openai")
    monkeypatch.setenv("OPENAI_MODEL", "test-configured-model")
    calls = []

    async def snapshot(request, token):
        assert token == "test-user"
        return sample()

    def provider(request):
        assert request.url.host == "api.openai.com"
        assert request.url.path == "/v1/chat/completions"
        assert request.headers["Authorization"] == "Bearer test-openai"
        body = json.loads(request.content)
        assert body["model"] == "test-configured-model"
        assert body["response_format"] == {"type": "json_object"}
        assert body["max_completion_tokens"] == 256
        calls.append(body)
        if len(calls) > 1:
            return httpx.Response(429, json={"error":{"code":429,"message":"Test quota exceeded"}})
        return httpx.Response(200, json={
            "id":"test-completion","object":"chat.completion","created":1,"model":body["model"],
            "system_fingerprint": None,
            "choices":[{"index":0,"finish_reason":"stop","message":{"role":"assistant","content":'{"intent":"profit"}'}}],
        })

    monkeypatch.setattr(main, "snapshot", snapshot)

    async def exercise():
        async with (
            httpx.AsyncClient(transport=httpx.MockTransport(provider)) as sdk_transport,
            httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as app,
        ):
            monkeypatch.setattr(main.app.state, "http", sdk_transport, raising=False)
            auth = {"Authorization":"Bearer test-user"}

            async def ask(text):
                response = await app.post("/api/v1/voice/interpret", headers=auth, json={"text":text})
                assert response.status_code == 200
                return response.json()

            assert (await app.get("/api/v1/health")).json()["intent_fallback_provider"] == "openai"
            assert "estimated profit" in (await ask("How much profit did I make today?"))["message"]
            assert (await ask("Sold 10 kg of rice at ₹50 per kg"))["field"] == "payment"
            assert not calls
            assert "estimated profit" in (await ask("Work out my net earnings for today."))["message"]
            assert (await ask("Explain this query."))["type"] == "answer"
            assert len(calls) == 2

            monkeypatch.setattr(main, "OPENAI", "")
            assert (await app.get("/api/v1/health")).json()["intent_fallback_provider"] is None
            assert (await ask("Work out my net earnings for today."))["type"] == "answer"
            assert len(calls) == 2

    asyncio.run(exercise())


def test_romanized_and_native_sales_questions_override_an_unfinished_sale(monkeypatch):
    async def snapshot(_request, _token):
        return sample()

    monkeypatch.setattr(main, "snapshot", snapshot)
    monkeypatch.setattr(main, "OPENAI", "")
    monkeypatch.setattr(main, "SARVAM", "")

    async def exercise():
        async with (
            main.app.router.lifespan_context(main.app),
            httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as app,
        ):
            auth = {"Authorization": "Bearer test-user"}
            for text, language, prefix in (
                ("Ajk ki ki bikri hoyeche dokane", "bn", "আজকের মোট বিক্রি"),
                ("আজকে দোকানে কি বিক্রি হচ্ছে বলবে?", "bn", "আজকের মোট বিক্রি"),
                ("आज दुकान में क्या बिका?", "hi", "आज की कुल बिक्री"),
                ("What sold in the shop today?", "en", "Today's sales total"),
            ):
                result = await app.post("/api/v1/voice/interpret", headers=auth, json={
                    "text": text, "language": "hi", "auto_language": True,
                    "draft": {"intent": "sale", "product_id": "rice"},
                })
                assert result.status_code == 200
                answer = result.json()
                assert answer["type"] == "answer" and answer["language"] == language
                assert answer["message"].startswith(prefix)
                assert "₹1,950" in answer["message"] and "Rice" in answer["message"]
                assert "Transport" not in answer["message"] and "draft" not in answer

            answer = await app.post("/api/v1/voice/interpret", headers=auth, json={
                "text": "আজ দশ কেজি চাল বিক্রি করেছি, প্রতি কেজি পঞ্চাশ টাকা।", "language": "hi", "auto_language": True,
            })
            assert answer.json()["field"] == "payment" and answer.json()["language"] == "bn"

    asyncio.run(exercise())


def test_inventory_clarification_offers_real_choices_and_validates_selection(monkeypatch):
    data = sample()
    rice = data["products"][0]
    data["products"] = [
        {**rice, "name":"Basmati Rice", "aliases":[]},
        {**rice, "id":"sona", "name":"Sona Masuri Rice", "aliases":[]},
    ]

    async def snapshot(_request, _token):
        return data

    monkeypatch.setattr(main, "snapshot", snapshot)
    monkeypatch.setattr(main, "SARVAM", "")
    monkeypatch.setattr(main, "OPENAI", "")

    async def exercise():
        async with (
            main.app.router.lifespan_context(main.app),
            httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as app,
        ):
            auth = {"Authorization":"Bearer test-user"}

            async def ask(text, **fields):
                return await app.post("/api/v1/voice/interpret", headers=auth, json={"text":text, **fields})

            unavailable = (await ask("sugar")).json()
            assert "couldn't match" in unavailable["message"]
            result = (await ask("rice", draft=unavailable["draft"])).json()
            assert "More than one product" in result["message"]
            assert result["product_choices"] == [
                {"id":"rice", "name":"Basmati Rice"}, {"id":"sona", "name":"Sona Masuri Rice"},
            ]
            choice = await ask("Basmati Rice", draft=result["draft"], product_choice="rice")
            assert choice.json()["message"] == "You have 35 kg of Basmati Rice in stock."
            invalid = await ask("Other shop", draft=result["draft"], product_choice="not-in-this-shop")
            assert invalid.status_code == 422

            data["products"] = []
            empty = (await ask("rice")).json()
            assert "inventory is empty" in empty["message"] and empty["product_choices"] == []

    asyncio.run(exercise())
