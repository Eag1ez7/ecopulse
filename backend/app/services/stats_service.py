"""WORKFLOW 3 (аналитика): платформа бойынша жиынтық статистика (SQL агрегаттар)."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Event, Registration, Report, Volunteer
from app.schemas import ReportStatus


def _count(db: Session, model) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


def get_stats(db: Session) -> dict:
    by_status = {s.value: 0 for s in ReportStatus}
    rows = db.execute(select(Report.status, func.count()).group_by(Report.status))
    for status, n in rows:
        by_status[status] = n
    return {
        "reports_total": sum(by_status.values()),
        "reports_by_status": by_status,
        "volunteers_total": _count(db, Volunteer),
        "events_total": _count(db, Event),
        "registrations_total": _count(db, Registration),
    }
