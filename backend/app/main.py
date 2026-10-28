import logging
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from app.config import settings
from app.database import init_db, AsyncSessionLocal
from app.services.seed_data import seed_database
from app.services.scheduler import scheduler
from app.routers import (
    auth,
    services,
    leads,
    market,
    settings as settings_router,
    discovery,
    health,
    pipeline,
    personalization,
    community,
    notifications,
    analytics,
    telegram
)

# Configure logging
logging.basicConfig(
    level=logging.INFO if not settings.DEBUG else logging.DEBUG,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("app.main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown lifecycle management."""
    logger.info("Initializing database tables...")
    await init_db()

    logger.info("Seeding starter service catalog and demo data...")
    async with AsyncSessionLocal() as db:
        await seed_database(db)
        # Execute an initial scan to populate immediate opportunities
        await scheduler.scan_and_qualify_leads(db)

    # Start 24/7 background scheduler loop
    logger.info("Starting background monitoring scheduler...")
    scheduler.start()

    yield

    logger.info("Shutting down background scheduler...")
    scheduler.stop()


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Continuously discovers Reddit freelance opportunities, scores buying intent, and crafts personalized outreach proposals.",
    version="1.0.0",
    lifespan=lifespan
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount API routers
app.include_router(health.router)
app.include_router(auth.router, prefix=settings.API_V1_PREFIX)
app.include_router(services.router, prefix=settings.API_V1_PREFIX)
app.include_router(leads.router, prefix=settings.API_V1_PREFIX)
app.include_router(market.router, prefix=settings.API_V1_PREFIX)
app.include_router(settings_router.router, prefix=settings.API_V1_PREFIX)
app.include_router(discovery.router, prefix=settings.API_V1_PREFIX)
app.include_router(health.router, prefix=settings.API_V1_PREFIX)
app.include_router(pipeline.router, prefix=settings.API_V1_PREFIX)
app.include_router(personalization.router, prefix=settings.API_V1_PREFIX)
app.include_router(community.router, prefix=settings.API_V1_PREFIX)
app.include_router(notifications.router, prefix=settings.API_V1_PREFIX)
app.include_router(analytics.router, prefix=settings.API_V1_PREFIX)
app.include_router(telegram.router, prefix=settings.API_V1_PREFIX)


# Optional Static Frontend Mounting (Single-container Render deployment support)
frontend_static_dir = os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "out")
if os.path.exists(frontend_static_dir):
    app.mount("/_next", StaticFiles(directory=os.path.join(frontend_static_dir, "_next")), name="next_static")
    
    @app.get("/{full_path:path}")
    async def serve_frontend_spa(full_path: str):
        # Allow API endpoints to route naturally
        if full_path.startswith("api/") or full_path == "health":
            return
        candidate_file = os.path.join(frontend_static_dir, full_path)
        if os.path.isfile(candidate_file):
            return FileResponse(candidate_file)
        # SPA index fallback
        index_file = os.path.join(frontend_static_dir, "index.html")
        if os.path.isfile(index_file):
            return FileResponse(index_file)
