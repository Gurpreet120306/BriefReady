
import asyncio

from app.services.analyzer import analyze_request


async def main():

    project_request = (
        "Build a modern website quickly."
    )

    print("Original Request:")
    print(project_request)

    print("\nAnalyzing request...\n")

    brief = await analyze_request(project_request)

    print(brief.model_dump_json(indent=4))


if __name__ == "__main__":
    asyncio.run(main())
