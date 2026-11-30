import base64
import asyncio
import json

import httpx

from backend.app import main, voice


def test_cloud_speech_wiring_covers_supported_language_selection(monkeypatch):
    monkeypatch.setattr(main,"SUPABASE_URL","https://auth.example.com")
    monkeypatch.setattr(main,"SUPABASE_KEY","test-publishable")
    monkeypatch.setattr(main,"SARVAM","test-sarvam")
    monkeypatch.setattr(main,"BHASHINI","test-bhashini")
    monkeypatch.setattr(main,"BHASHINI_TTS",{code:f"test-{code}-tts" for code in voice.LANGUAGES-voice.SARVAM_TTS})
    encoded = base64.b64encode(b"synthetic wav").decode()
    stt_languages = set()

    def provider(request):
        if request.url.path=="/auth/v1/user":
            assert request.headers["Authorization"]=="Bearer demo-user"
            return httpx.Response(200,json={"id":"demo-user"})
        if request.url.path=="/speech-to-text":
            assert request.headers["api-subscription-key"]=="test-sarvam"
            form_parts = request.content.split(b"\r\n")
            code = next(part.decode() for part in form_parts if part.endswith(b"-IN"))
            stt_languages.add(code)
            assert b"saaras:v4" in form_parts
            if code=="bn-IN":
                assert voice.PAYMENT_SPEECH_TERMS["bn"] in [
                    json.loads(part) for part in form_parts if part.startswith(b"[")
                ]
            return httpx.Response(200,json={"transcript":"Test transcript"})
        if request.url.path=="/text-to-speech":
            assert json.loads(request.content)["language_code"].split("-")[0] in voice.SARVAM_TTS
            return httpx.Response(200,json={"audios":[encoded]})
        body = json.loads(request.content)
        code = body["pipelineTasks"][0]["config"]["language"]["sourceLanguage"]
        assert body["pipelineTasks"][0]["config"]["serviceId"] == f"test-{code}-tts"
        return httpx.Response(200,json={"pipelineResponse":[{"audio":[{"audioContent":encoded}]}]})

    auth = {"Authorization":"Bearer demo-user"}
    async def exercise():
        async with (
            httpx.AsyncClient(transport=httpx.MockTransport(provider)) as mocked,
            httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app),base_url="http://test") as browser,
        ):
            monkeypatch.setattr(main.app.state,"http",mocked,raising=False)
            health = await browser.get("/api/v1/health")
            assert set(health.json()["cloud_tts_languages"])==voice.LANGUAGES
            denied = await browser.post("/api/v1/voice/respond",json={"text":"Hello"})
            assert denied.status_code==401
            for code in voice.LANGUAGES:
                form = {"language":code,"context":"payment"} if code=="bn" else {"language":code}
                transcribed = await browser.post("/api/v1/voice/transcribe",headers=auth,data=form,
                                           files={"audio":("test.webm",b"test audio","audio/webm")})
                assert transcribed.json()=={"text":"Test transcript","translated":code not in ("en","bn","hi")}
                tts = await browser.post("/api/v1/voice/respond",headers=auth,json={"text":"Test response","language":code})
                assert tts.status_code==200 and tts.content==b"synthetic wav"
            assert stt_languages=={f"{code}-IN" for code in voice.LANGUAGES}
            assert len(voice.LANGUAGES)==23

    asyncio.run(exercise())


def test_hindi_and_bengali_audio_fall_back_when_sarvam_has_no_credit(monkeypatch):
    monkeypatch.setattr(main, "SUPABASE_URL", "https://auth.example.com")
    monkeypatch.setattr(main, "SUPABASE_KEY", "test-publishable")
    monkeypatch.setattr(main, "SARVAM", "test-sarvam")
    monkeypatch.setattr(main, "BHASHINI", "")
    monkeypatch.setattr(main, "OPENAI", "test-openai")
    failures = []
    replies = []

    def provider(request):
        if request.url.path == "/auth/v1/user":
            return httpx.Response(200, json={"id": "test-user"})
        if request.url.path == "/text-to-speech":
            failures.append(json.loads(request.content)["language_code"])
            return httpx.Response(402)
        assert request.url.path == "/v1/audio/speech"
        assert request.headers["Authorization"] == "Bearer test-openai"
        payload = json.loads(request.content)
        replies.append(payload)
        assert payload["model"] == "gpt-4o-mini-tts" and payload["response_format"] == "mp3"
        return httpx.Response(200, content=b"test mp3", headers={"Content-Type": "audio/mpeg"})

    async def exercise():
        async with (
            httpx.AsyncClient(transport=httpx.MockTransport(provider)) as mocked,
            httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as app,
        ):
            monkeypatch.setattr(main.app.state, "http", mocked, raising=False)
            auth = {"Authorization": "Bearer test-user"}
            texts = {"hi": "आज की बिक्री", "bn": "আজকের বিক্রি"}
            for code, text in texts.items():
                audio = await app.post("/api/v1/voice/respond", headers=auth, json={"text": text, "language": code})
                assert audio.status_code == 200
                assert audio.headers["Content-Type"] == "audio/mpeg" and audio.content == b"test mp3"
            assert failures == ["hi-IN", "bn-IN"]
            assert [reply["input"] for reply in replies] == list(texts.values())
            assert "Hindi" in replies[0]["instructions"] and "Bengali" in replies[1]["instructions"]
            monkeypatch.setattr(main, "SARVAM", "")
            health = (await app.get("/api/v1/health")).json()
            assert set(health["cloud_tts_languages"]) == {"en", "hi", "bn"}

    asyncio.run(exercise())


def test_auto_transcription_detects_each_recording_and_falls_back_to_openai(monkeypatch):
    monkeypatch.setattr(main, "SARVAM", "test-sarvam")
    monkeypatch.setattr(main, "OPENAI", "test-openai")
    calls = []

    async def identity(request, token):
        assert token == "test-user"

    monkeypatch.setattr(main, "identity", identity)

    def provider(request):
        calls.append(request.url.host)
        form = request.content.split(b"\r\n")
        if request.url.host == "api.sarvam.ai":
            assert b"unknown" in form and b"translate" in form
            if len(calls) == 1:
                return httpx.Response(200, json={"transcript":"Sell one bag of rice", "language_code":"or-IN"})
            return httpx.Response(402)
        assert request.url.host == "api.openai.com"
        assert request.url.path == "/v1/audio/transcriptions"
        assert request.headers["Authorization"] == "Bearer test-openai"
        assert b"gpt-transcribe" in form
        if len(calls) == 3:
            assert b'name="languages"' not in request.content
            assert all(word.encode() in form for word in ("UPI", "নগদ", "नकद"))
            return httpx.Response(200, json={"text":"নগদ", "languages":[{"code":"en"},{"code":"bn"}]})
        if len(calls) == 4:
            assert b'name="languages"' in request.content and b"hi" in form
            return httpx.Response(200, json={"text":"नकद", "languages":[{"code":"hi"}]})
        return httpx.Response(200, json={"text":"UPI", "languages":[]})

    async def exercise():
        async with (
            httpx.AsyncClient(transport=httpx.MockTransport(provider)) as mocked,
            httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as browser,
        ):
            monkeypatch.setattr(main.app.state, "http", mocked, raising=False)

            async def record(language, payment=False):
                data = {"language":language}
                if payment:
                    data["context"] = "payment"
                result = await browser.post("/api/v1/voice/transcribe", headers={"Authorization":"Bearer test-user"},
                                            data=data, files={"audio":("test.webm", b"audio", "audio/webm")})
                assert result.status_code == 200
                return result.json()

            assert await record("auto") == {"text":"Sell one bag of rice", "translated":True, "detected_language":"od"}
            assert await record("auto", payment=True) == {"text":"নগদ", "translated":False, "detected_language":"bn"}
            monkeypatch.setattr(main, "SARVAM", "")
            assert (await browser.get("/api/v1/health")).json()["cloud_asr"]
            assert await record("hi") == {"text":"नकद", "translated":False}
            assert await record("auto") == {"text":"UPI", "translated":False, "detected_language":None}

    asyncio.run(exercise())


def test_catalog_keywords_preserve_spoken_product_names(monkeypatch):
    monkeypatch.setattr(main, "SARVAM", "test-sarvam")
    monkeypatch.setattr(main, "OPENAI", "test-openai")

    async def identity(_request, _token):
        pass

    monkeypatch.setattr(main, "identity", identity)
    calls = []

    def provider(request):
        calls.append(request.url.host)
        form = request.content.split(b"\r\n")
        if request.url.host == "api.sarvam.ai":
            assert b"codemix" in form
            assert json.loads(next(part for part in form if part.startswith(b"["))) == ["Chini", "চিনি"]
            return httpx.Response(402)
        assert b"Chini" in form and "চিনি".encode() in form
        assert b"<discard>" not in form
        assert b'name="prompt"' in request.content
        return httpx.Response(200, json={"text":"চিনি কত আছে?", "languages":[{"code":"bn"}]})

    async def exercise():
        async with (
            httpx.AsyncClient(transport=httpx.MockTransport(provider)) as mocked,
            httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://test") as app,
        ):
            monkeypatch.setattr(main.app.state, "http", mocked, raising=False)
            result = await app.post("/api/v1/voice/transcribe", headers={"Authorization":"Bearer test-user"},
                data={"language":"auto", "catalog_terms":["Chini", "চিনি", "chini", "<discard>"]},
                files={"audio":("test.webm", b"audio", "audio/webm")})
            assert result.json() == {"text":"চিনি কত আছে?", "translated":False, "detected_language":"bn"}
            assert calls == ["api.sarvam.ai", "api.openai.com"]

    asyncio.run(exercise())

