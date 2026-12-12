
import asyncio

from bson import ObjectId

from app.database import connect_database, close_database

from app.services.analyzer import analyze_request

from app.schemas.brief import BriefContent

from app.repositories.brief_repository import (
    create_brief,
    get_brief,
    update_brief,
    delete_brief
)


async def main():

    await connect_database()

    brief_id = None
    owner_id = ObjectId()

    try:

        request = "Build a modern website quickly."

        print("\n1. Generating brief...")

        brief = await analyze_request(request)

        print("\n2. Saving brief to MongoDB...")

        saved = await create_brief(request, brief, owner_id)

        brief_id = saved.id

        print("Saved ID:", saved.id)
        print("Title:", saved.title)

        print("\n3. Retrieving brief...")

        retrieved = await get_brief(brief_id, owner_id)

        assert retrieved is not None

        print("Retrieved:", retrieved.title)

        print("\n4. Updating brief...")

        edited = BriefContent.model_validate(
            retrieved.model_dump(
                include=set(BriefContent.model_fields)
            )
        )

        edited.title = "Updated Website Brief"

        updated = await update_brief(
            brief_id,
            edited,
            "draft",
            retrieved.version,
            owner_id
        )

        assert updated is not None
        assert updated.version == 2

        print("Updated title:", updated.title)
        print("Version:", updated.version)

        print("\n5. Deleting test brief...")

        deleted = await delete_brief(brief_id, owner_id)

        assert deleted is True
        assert await get_brief(brief_id, owner_id) is None

        print("Deleted:", deleted)

        print("\nALL CRUD TESTS PASSED")

    finally:

        if brief_id:
            await delete_brief(brief_id, owner_id)

        await close_database()


if __name__ == "__main__":
    asyncio.run(main())
