from app.services.scope_rules import review_new_draft

import json

from pydantic import ValidationError

from app.schemas.brief import BriefRequest, BriefContent

from app.services.ai_client import generate_ai_response
from app.services.prompts import SYSTEM_PROMPT
from app.services.validator import (
    validate_brief,
    BriefValidationError
)


MAX_ATTEMPTS = 2


class AnalysisError(RuntimeError):
    pass


async def analyze_request(
    project_request: str
) -> BriefContent:

    # Validate the original input
    request = BriefRequest(
        project_request=project_request
    )

    original_request = request.project_request

    last_error = None

    for attempt in range(MAX_ATTEMPTS):

        user_payload = {
            "project_request": original_request
        }

        if last_error is not None:
            user_payload["retry_instruction"] = (
                "Previous output failed validation. "
                "Return a corrected JSON brief with a nonempty professional_draft. "
                "Ensure all quotations exist exactly "
                "in the original project request."
            )

        raw_response = await generate_ai_response(
            system_prompt=SYSTEM_PROMPT,
            user_prompt=json.dumps(
                user_payload,
                ensure_ascii=False
            )
        )

        try:

            # Validate JSON and schema
            brief = BriefContent.model_validate_json(
                raw_response
            )
            if not brief.professional_draft:
                raise BriefValidationError("A professional draft is required.")

            # Validate evidence and business rules
            validated_brief = validate_brief(
                brief,
                original_request
            )

            return review_new_draft(validated_brief, original_request)

        except (
            ValidationError,
            BriefValidationError
        ) as error:

            last_error = error

    raise AnalysisError(
        "Unable to generate a valid project brief "
        "after two attempts."
    ) from last_error
