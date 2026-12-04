from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import StatsOut
from app.services import stats_service

router = APIRouter(prefix="/api", tags=["System"])


@router.get("/health")
def health(db: Session = Depends(get_db)):
    """Деплой платформасы осы endpoint-пен сервисті тексереді (health check)."""
    try:
        db.execute(text("SELECT 1"))  # дерекқор қосылымын тексеру
    except SQLAlchemyError:
        return JSONResponse(status_code=503, content={
            "status": "error", "name": "EcoPulse", "database": "unavailable"})
    return {"status": "ok", "name": "EcoPulse", "database": "connected"}


@router.get("/stats", response_model=StatsOut)
def stats(db: Session = Depends(get_db)):
    return stats_service.get_stats(db)
