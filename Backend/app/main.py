
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.sessions import SessionMiddleware
from app.repositories.brief_repository import create_project_indexes
from app.routes.briefs import router as briefs_router

from app.config import settings
from app.database import connect_database, close_database
from app.routes.account_data import router as account_router
from app.routes.auth import create_auth_indexes, router as auth_router
from app.routes.google_auth import router as google_auth_router




@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await connect_database()
        await create_auth_indexes()
        await create_project_indexes()
        yield
    finally:
        await close_database()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan
)

app.include_router(account_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")

if all((
    settings.GOOGLE_CLIENT_ID,
    settings.GOOGLE_CLIENT_SECRET,
    settings.GOOGLE_REDIRECT_URI,
    settings.OAUTH_SESSION_SECRET,
)):
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.OAUTH_SESSION_SECRET,
        session_cookie="briefready_oauth",
        max_age=600,
        same_site="lax",
        https_only=settings.AUTH_COOKIE_SECURE,
    )
    app.include_router(google_auth_router, prefix="/api/v1")

app.include_router(
    briefs_router,
    prefix="/api/v1"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.trusted_frontend_origins,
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

from app.routes.workspace import router as workspace_router
app.include_router(workspace_router, prefix="/api/v1")
