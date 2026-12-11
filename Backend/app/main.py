
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes.briefs import router as briefs_router

from app.config import settings
from app.database import connect_database, close_database
from app.routes.auth import create_auth_indexes, router as auth_router




@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await connect_database()
        await create_auth_indexes()
        yield
    finally:
        await close_database()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan
)

# Add alongside your existing app.include_router calls.
app.include_router(auth_router, prefix="/api/v1")

app.include_router(
    briefs_router,
    prefix="/api/v1"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_ORIGIN],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


@app.get("/")
async def root():
    return {
        "application": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "message": "Backend is running"
    }


@app.get("/api/v1/health")
async def health_check():
    return {"status": "healthy"}
