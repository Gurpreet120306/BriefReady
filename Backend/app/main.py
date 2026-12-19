
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.sessions import SessionMiddleware
from app.repositories.brief_repository import create_project_indexes
from app.routes.briefs import router as briefs_router

from app.config import settings
from app.database import connect_database, close_database
from app.routes.account_data import router as account_router
from app.routes.account_lifecycle import router as account_lifecycle_router
from app.routes.auth import create_auth_indexes, router as auth_router
from app.routes.direct_messages import create_message_indexes, router as messages_router
from app.routes.feedback import router as feedback_router
from app.routes.google_auth import router as google_auth_router
from app.routes.facebook_auth import router as facebook_auth_router
from app.routes.social_auth import providers as extra_social_providers, router as social_auth_router




@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await connect_database()
        await create_auth_indexes()
        await create_project_indexes()
        await create_message_indexes()
        yield
    finally:
        await close_database()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan
)

app.include_router(account_router, prefix="/api/v1")
app.include_router(account_lifecycle_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(messages_router, prefix="/api/v1")
app.include_router(feedback_router, prefix="/api/v1")

google_enabled = all((
    settings.GOOGLE_CLIENT_ID,
    settings.GOOGLE_CLIENT_SECRET,
    settings.GOOGLE_REDIRECT_URI,
))
facebook_enabled = all((
    settings.FACEBOOK_APP_ID,
    settings.FACEBOOK_APP_SECRET,
    settings.FACEBOOK_REDIRECT_URI,
))

if settings.OAUTH_SESSION_SECRET and (google_enabled or facebook_enabled or extra_social_providers):
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.OAUTH_SESSION_SECRET,
        session_cookie="briefready_oauth",
        max_age=600,
        same_site="lax",
        https_only=settings.AUTH_COOKIE_SECURE,
    )
    if google_enabled:
        app.include_router(google_auth_router, prefix="/api/v1")
    if facebook_enabled:
        app.include_router(facebook_auth_router, prefix="/api/v1")
    if extra_social_providers:
        app.include_router(social_auth_router, prefix="/api/v1")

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
