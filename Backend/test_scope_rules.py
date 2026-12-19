import asyncio
from unittest.mock import AsyncMock

from app.services import analyzer
from app.schemas.brief import BriefContent
from app.services.scope_rules import review_new_draft
from app.services.validator import validate_brief, BriefValidationError
import pytest


def test_analysis_retries_incomplete_provider_response(monkeypatch):
    request = "Build a booking page. Accept payment in person only."
    draft = BriefContent(
        title="Booking page",
        professional_draft=request,
        confirmed_requirements=[{
            "requirement": "Accept payment in person only",
            "source_quote": "Accept payment in person only.",
        }],
    )
    provider = AsyncMock(side_effect=[ValueError("Gemini output limit reached"), draft.model_dump_json()])
    monkeypatch.setattr(analyzer, "generate_ai_response", provider)

    result = asyncio.run(analyzer.analyze_request(request))

    assert provider.await_count == 2
    assert "retry_instruction" in provider.await_args.kwargs["user_prompt"]
    assert result.professional_draft == request
    assert result.confirmed_requirements[0].source_quote == "Accept payment in person only."


def test_vague_intake():
    brief = BriefContent(title="Website")
    request = "Build a modern website quickly.\n\nClarifications supplied by the client\n\nBriefReady intake preferences\nAnswer: familiar"
    result = review_new_draft(brief, request)
    assert [u.quote for u in result.unclear_wording] == ["modern", "quickly"]
    assert not result.deliverables


def test_conflicting_page_and_deadline():
    text = "Build a single-page website with five separate pages. We need it within two weeks, but the deadline is undecided."
    draft = BriefContent(title="Website", confirmed_requirements=[
        {"requirement": "Five pages", "source_quote": "five separate pages"}
    ])
    result = review_new_draft(draft, text)
    assert not result.confirmed_requirements
    assert {q.related_topic for q in result.client_questions} == {"Page count", "Deadline"}


def test_exact_evidence_and_minimal_input():
    text = "I need an app."
    draft = BriefContent(title="App", confirmed_requirements=[
        {"requirement": "Add online payments", "source_quote": "payments"}
    ])
    with pytest.raises(BriefValidationError):
        validate_brief(draft, text)


def test_intake_instruction_cannot_be_evidence():
    draft = BriefContent(title="App", confirmed_requirements=[
        {"requirement": "Choose a framework", "source_quote": "framework"}
    ])
    text = "App request\n\nClarifications supplied by the client\n\nBriefReady intake preferences\nAnswer: choose framework"
    assert not review_new_draft(draft, text).confirmed_requirements

