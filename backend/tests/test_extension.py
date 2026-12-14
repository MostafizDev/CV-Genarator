"""The Chrome extension's /api/extension/* endpoints."""

import services.ai.router as ai_router
from tests.test_api import MockAiProvider, _client_as, client, setup_db  # noqa: F401  (client/setup_db are fixtures)
from tests.test_gap_analysis import PROFILE_PAYLOAD, _mock_get_provider

JOB = {
    "title": "Senior Backend Engineer",
    "company": "Acme",
    "description": "We need Python and Go. 5+ years of experience. AWS certification preferred.",
    "url": "https://www.linkedin.com/jobs/view/4498640172/",
}


def _ready(client, monkeypatch):
    client.post("/api/profile", json=PROFILE_PAYLOAD)
    monkeypatch.setattr(ai_router, "get_provider", _mock_get_provider)


def test_extension_endpoints_require_a_signed_in_user():
    from fastapi.testclient import TestClient
    from main import app

    anon = TestClient(app)
    assert anon.post("/api/extension/analyze", json=JOB).status_code == 401
    assert anon.post("/api/extension/generate", json=JOB).status_code == 401


def test_analyze_returns_the_match_score_and_gaps(client, monkeypatch):
    _ready(client, monkeypatch)
    res = client.post("/api/extension/analyze", json=JOB)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["gap_analysis_enabled"] is True
    ga = body["gap_analysis"]
    assert isinstance(ga["score"], int)
    assert any(g["requirement"] == "Go" for g in ga["gaps"])
    # Analyzing alone saves nothing to the tracker.
    assert client.get("/api/applications").json() == []


def test_analyze_respects_the_gap_analysis_preference(client, monkeypatch):
    _ready(client, monkeypatch)
    client.put("/api/preferences", json={"gap_analysis_enabled": False})
    res = client.post("/api/extension/analyze", json=JOB)
    assert res.status_code == 200
    assert res.json() == {"gap_analysis_enabled": False, "gap_analysis": None}


def test_generate_creates_documents_and_a_tracker_entry(client, monkeypatch):
    _ready(client, monkeypatch)
    res = client.post("/api/extension/generate", json=JOB)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["cover_letter"]
    assert body["application_id"]
    # Contact details come from the profile verbatim, never from the AI.
    assert body["cv"]["full_name"] == PROFILE_PAYLOAD["full_name"]
    assert body["cv"]["email"] == PROFILE_PAYLOAD["email"]
    assert body["gap_analysis"]["score"] is not None

    apps = client.get("/api/applications").json()
    assert len(apps) == 1
    assert apps[0]["company"] == "Acme" and apps[0]["position"] == "Senior Backend Engineer"


def test_generate_reuses_a_gap_analysis_from_analyze(client, monkeypatch):
    calls = []

    class CountingProvider(MockAiProvider):
        def generate(self, prompt, system_prompt=""):
            calls.append(system_prompt)
            return super().generate(prompt, system_prompt)

    client.post("/api/profile", json=PROFILE_PAYLOAD)
    monkeypatch.setattr(
        ai_router,
        "get_provider",
        lambda db, user_id=None, provider_override=None: ai_router.ResolvedProvider(
            provider=CountingProvider(), provider_name="groq", model="m"
        ),
    )
    previous = {"score": 42, "gaps": [], "matched_count": 1, "total_count": 2, "note": None}
    res = client.post("/api/extension/generate", json={**JOB, "gap_analysis": previous})
    assert res.status_code == 200, res.text
    assert res.json()["gap_analysis"]["score"] == 42
    assert not any("REQUIREMENTS EXTRACTION" in c for c in calls)


def test_generate_skips_gap_analysis_when_turned_off(client, monkeypatch):
    _ready(client, monkeypatch)
    client.put("/api/preferences", json={"gap_analysis_enabled": False})
    previous = {"score": 42, "gaps": [], "matched_count": 1, "total_count": 2, "note": None}
    res = client.post("/api/extension/generate", json={**JOB, "gap_analysis": previous})
    assert res.status_code == 200
    assert res.json()["gap_analysis"] is None


def test_generate_without_an_ai_key_explains_what_to_do(client):
    client.post("/api/profile", json=PROFILE_PAYLOAD)
    res = client.post("/api/extension/generate", json=JOB)
    assert res.status_code == 400
    assert "provider" in res.json()["detail"].lower()


def test_jobs_are_validated(client, monkeypatch):
    _ready(client, monkeypatch)
    assert client.post("/api/extension/analyze", json={**JOB, "description": "   "}).status_code == 422
    assert client.post("/api/extension/analyze", json={**JOB, "title": ""}).status_code == 422
    assert client.post("/api/extension/analyze", json={**JOB, "description": "x" * 30001}).status_code == 422
    assert client.post("/api/extension/analyze", json={**JOB, "url": "https://evil.example/jobs/view/1"}).status_code == 422
    assert client.post("/api/extension/analyze", json={**JOB, "url": None}).status_code == 200


def test_users_only_see_their_own_extension_generations(client, monkeypatch):
    _ready(client, monkeypatch)
    client.post("/api/extension/generate", json=JOB)
    other = _client_as("other-ext-user", "other@example.com", "Other")
    assert other.get("/api/applications").json() == []
