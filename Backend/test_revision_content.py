import pytest
from fastapi import HTTPException

from app.routes.briefs import ContextualRevisionRequest, revise_draft_endpoint


@pytest.mark.parametrize("change", [
    {"instruction": "sending nudes"},
    {"selected": [{"action": "Add", "title": "Send nudes"}]},
    {"selected": [{"action": "Edit", "title": "Product photos", "replacement": "Send nude photos"}]},
])
def test_revision_blocks_intimate_media_requests_before_generation(change):
    import asyncio

    source = ContextualRevisionRequest(
        original_request="Build a store.", current_draft="Build a store.", **change
    )
    with pytest.raises(HTTPException) as failure:
        asyncio.run(revise_draft_endpoint(source, {}))
    assert failure.value.status_code == 422
    assert "cannot be added" in failure.value.detail
