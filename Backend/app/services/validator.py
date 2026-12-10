
from app.schemas.brief import BriefContent


class BriefValidationError(ValueError):
    pass


def validate_brief(
    brief: BriefContent,
    original_request: str,
    is_generation: bool = True
) -> BriefContent:

    errors = []

    # Validate confirmed requirements
    for item in brief.confirmed_requirements:

        if item.source_quote not in original_request:
            errors.append(
                f"Invalid requirement quote: "
                f"{item.source_quote}"
            )

    # Validate ambiguous wording
    for item in brief.unclear_wording:

        if item.quote not in original_request:
            errors.append(
                f"Invalid unclear wording quote: "
                f"{item.quote}"
            )

    # Validate deliverables
    for item in brief.deliverables:

        if item.status == "confirmed":

            if not item.source_quote:
                errors.append(
                    f"Missing evidence for: {item.title}"
                )

        if item.source_quote:
            if item.source_quote not in original_request:
                errors.append(
                    f"Invalid deliverable quote: "
                    f"{item.source_quote}"
                )

        if is_generation and item.completed:
            errors.append(
                f"New deliverable cannot be completed: "
                f"{item.title}"
            )

    if errors:
        raise BriefValidationError(
            "; ".join(errors)
        )

    return brief
