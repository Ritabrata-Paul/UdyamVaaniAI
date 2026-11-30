import asyncio
import json

import httpx

from backend.app import main
from backend.app.preview import sample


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
