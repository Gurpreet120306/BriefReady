
from pymongo import AsyncMongoClient
from app.config import settings


client = AsyncMongoClient(
    settings.MONGODB_URI,
    serverSelectionTimeoutMS=5000,
    tz_aware=True
)

database = client[settings.MONGODB_DB]

briefs_collection = database["briefs"]


async def connect_database():
    await client.admin.command("ping")
    print("MongoDB Atlas connected successfully")


async def close_database():
    await client.close()
