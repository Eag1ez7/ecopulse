"""Report өмірлік циклі: Open -> In Progress -> Resolved (-> Open)."""
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.exceptions import (BusinessRuleError, ConflictError, ForbiddenError,
                            NotFoundError)
from app.models import Report, User, Volunteer
from app.permissions import ensure_owner_or_admin, is_admin
from app.schemas import ReportCreate, ReportStatus, ReportUpdate
from app.services import volunteer_service

MAX_ACTIVE_REPORTS_PER_VOLUNTEER = 3


def get_or_404(db: Session, report_id: int, lock: bool = False) -> Report:
    report = db.get(Report, report_id, with_for_update=lock)
    if report is None:
        raise NotFoundError(f"Report {report_id} not found.")
    return report


def list_reports(db: Session, status: Optional[ReportStatus],
                 category: Optional[str], city: Optional[str], q: Optional[str],
                 skip: int, limit: int) -> list[Report]:
    stmt = select(Report)
    if status:
        stmt = stmt.where(Report.status == ReportStatus(status).value)
    if category:
        stmt = stmt.where(Report.category == getattr(category, "value", category))
    if city:
        stmt = stmt.where(func.lower(Report.city) == city.lower())
    if q:
        like = f"%{q}%"
        stmt = stmt.where(Report.title.ilike(like) | Report.description.ilike(like))
    stmt = stmt.order_by(Report.id.desc()).offset(skip).limit(limit)
    return list(db.scalars(stmt))


def create_report(db: Session, data: ReportCreate, owner: User) -> Report:
    report = Report(
        owner_id=owner.id,
        title=data.title, description=data.description,
        category=data.category.value, city=data.city, country=data.country,
        lat=data.lat, lng=data.lng, status=ReportStatus.open.value,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


def update_report(db: Session, report_id: int, data: ReportUpdate,
                  user: User) -> Report:
    report = get_or_404(db, report_id)
    ensure_owner_or_admin(report.owner_id, user,
                          "You can only edit your own reports.")
    if report.status == ReportStatus.resolved.value:
        raise ConflictError("Resolved report cannot be edited. Reopen it first.")
    for field, value in data.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(report, field, getattr(value, "value", value))
    db.commit()
    db.refresh(report)
    return report


def delete_report(db: Session, report_id: int, user: User) -> None:
    report = get_or_404(db, report_id)
    ensure_owner_or_admin(report.owner_id, user,
                          "You can only delete your own reports.")
    if report.status == ReportStatus.in_progress.value:
        raise ConflictError("Report is in progress. Resolve it before deleting.")
    db.delete(report)
    db.commit()


# ---------- WORKFLOW 1: report-ты волонтерге тағайындау ----------
def assign_volunteer(db: Session, report_id: int, volunteer_id: int) -> Report:
    report = get_or_404(db, report_id, lock=True)
    volunteer = volunteer_service.get_or_404(db, volunteer_id, lock=True)

    if report.status != ReportStatus.open.value:
        raise ConflictError(
            f"Only 'Open' reports can be assigned (current: {report.status})."
        )
    if volunteer.city.lower() != report.city.lower():
        raise BusinessRuleError(
            "Volunteer can only take reports from their own city "
            f"({volunteer.city} != {report.city})."
        )
    active = volunteer_service.active_report_ids(db, volunteer_id)
    if len(active) >= MAX_ACTIVE_REPORTS_PER_VOLUNTEER:
        raise ConflictError(
            f"Volunteer already has {MAX_ACTIVE_REPORTS_PER_VOLUNTEER} active reports."
        )

    report.assigned_volunteer_id = volunteer_id
    report.status = ReportStatus.in_progress.value
    db.commit()
    db.refresh(report)
    return report


def resolve_report(db: Session, report_id: int, user: User) -> Report:
    """Аяқтай алады: admin немесе report тағайындалған волонтердің иесі."""
    report = get_or_404(db, report_id, lock=True)
    if not is_admin(user):
        assignee = (db.get(Volunteer, report.assigned_volunteer_id)
                    if report.assigned_volunteer_id else None)
        if assignee is None or assignee.user_id != user.id:
            raise ForbiddenError(
                "Only an administrator or the assigned volunteer can resolve this report.")
    if report.status != ReportStatus.in_progress.value:
        raise ConflictError(
            "Only reports 'In Progress' can be resolved. Assign a volunteer first."
        )
    report.status = ReportStatus.resolved.value
    report.resolved_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(report)
    return report


def reopen_report(db: Session, report_id: int) -> Report:
    report = get_or_404(db, report_id, lock=True)
    if report.status != ReportStatus.resolved.value:
        raise ConflictError("Only resolved reports can be reopened.")
    report.status = ReportStatus.open.value
    report.assigned_volunteer_id = None
    report.resolved_at = None
    db.commit()
    db.refresh(report)
    return report
