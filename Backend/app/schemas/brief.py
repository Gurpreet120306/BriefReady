
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict


class BaseSchema(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True
    )


# User input
class BriefRequest(BaseSchema):
    mode: Literal["direct", "guided"] = "direct"
    project_request: str = Field(
        min_length=5,
        max_length=20000
    )


# Explicitly stated requirement
class ConfirmedRequirement(BaseSchema):
    requirement: str = Field(min_length=1)
    source_quote: str = Field(min_length=1)


# Ambiguous wording
class UnclearWording(BaseSchema):
    quote: str = Field(min_length=1)
    reason: str = Field(min_length=1)


# Missing information
class MissingDecision(BaseSchema):
    topic: str = Field(min_length=1)
    description: str = Field(min_length=1)


# Deliverables checklist
class Deliverable(BaseSchema):
    title: str = Field(min_length=1)
    status: Literal[
        "confirmed",
        "needs_clarification"
    ]
    source_quote: str | None = None
    completed: bool = False
    priority: Literal["urgent", "high", "medium", "low"] | None = None


# Questions for the client
class ClientQuestion(BaseSchema):
    question: str = Field(min_length=1)
    related_topic: str = Field(min_length=1)


class SavedClarification(BaseSchema):
    question: str
    answer: str
    topic: str = ""
    resolved: bool | None = None

class RecommendedIdea(BaseSchema):
    title: str = Field(min_length=1)
    reason: str = Field(min_length=1)

# Structured AI-generated output
class BriefContent(BaseSchema):
    title: str = Field(min_length=1)
    professional_draft: str = Field(default="", max_length=20000)

    recommended_ideas: list[RecommendedIdea] = Field(
        default_factory=list,
        max_length=5
    )

    confirmed_requirements: list[
        ConfirmedRequirement
    ] = Field(default_factory=list)

    unclear_wording: list[
        UnclearWording
    ] = Field(default_factory=list)

    missing_decisions: list[
        MissingDecision
    ] = Field(default_factory=list)

    deliverables: list[
        Deliverable
    ] = Field(default_factory=list)

    client_questions: list[
        ClientQuestion
    ] = Field(default_factory=list)
    


# Final API response
class BriefResponse(BriefContent):
    id: str
    original_request: str
    status: Literal["draft", "final"] = "draft"
    version: int = 1
    created_at: datetime
    updated_at: datetime
    agreed_changes: list[dict[str, str]] = Field(default_factory=list)
    delivery_stages: dict[str, str] = Field(default_factory=dict)
    delivery_ids: list[str] = Field(default_factory=list)
    clarifications: list[SavedClarification] = Field(default_factory=list)


class ProjectSummary(BaseSchema):
    id: str
    title: str
    status: Literal["draft", "final"]
    updated_at: datetime


class ProjectPage(BaseSchema):
    items: list[ProjectSummary]
    has_more: bool


# User-edited brief

class BriefUpdate(BaseSchema):
    professional_draft: str | None = Field(default=None, max_length=20000)

    version: int = Field(ge=1)
    removed_deliverable_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{24}$")

    title: str | None = Field(
        default=None,
        min_length=1
    )

    confirmed_requirements: list[
        ConfirmedRequirement
    ] | None = None

    unclear_wording: list[
        UnclearWording
    ] | None = None

    missing_decisions: list[
        MissingDecision
    ] | None = None

    deliverables: list[
        Deliverable
    ] | None = None

    client_questions: list[
        ClientQuestion
    ] | None = None

    status: Literal["draft", "final"] | None = None
