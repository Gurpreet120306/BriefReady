from app.schemas.brief import BriefContent
from app.services.scope_rules import review_new_draft
from app.services.validator import validate_brief, BriefValidationError
import pytest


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

