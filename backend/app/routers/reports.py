from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import User
from app.schemas import (AssignRequest, Category, ReportCreate, ReportOut,
                         ReportStatus, ReportUpdate)
from app.services import report_service as service

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get("", response_model=list[ReportOut])
def list_reports(
    status: Optional[ReportStatus] = None,
    category: Optional[Category] = None,
    city: Optional[str] = None,
    q: Optional[str] = Query(None, description="Search in title / description"),
    skip: int = Query(0, ge=0),
    limit: int = Query(1000, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    return service.list_reports(db, status, category, city, q, skip, limit)


@router.get("/{report_id}", response_model=ReportOut)
def get_report(report_id: int, db: Session = Depends(get_db)):
    return service.get_or_404(db, report_id)


@router.post("", response_model=ReportOut, status_code=201)
def create_report(item: ReportCreate, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    return service.create_report(db, item, user)


@router.patch("/{report_id}", response_model=ReportOut)
def update_report(report_id: int, item: ReportUpdate,
                  user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    return service.update_report(db, report_id, item, user)


@router.delete("/{report_id}")
def delete_report(report_id: int, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    service.delete_report(db, report_id, user)
    return {"message": "Report deleted."}


@router.post("/{report_id}/assign", response_model=ReportOut,
             dependencies=[Depends(require_admin)])
def assign_volunteer(report_id: int, item: AssignRequest,
                     db: Session = Depends(get_db)):
    return service.assign_volunteer(db, report_id, item.volunteer_id)


@router.patch("/{report_id}/resolve", response_model=ReportOut)
def resolve_report(report_id: int, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    return service.resolve_report(db, report_id, user)


@router.patch("/{report_id}/reopen", response_model=ReportOut,
              dependencies=[Depends(require_admin)])
def reopen_report(report_id: int, db: Session = Depends(get_db)):
    return service.reopen_report(db, report_id)
