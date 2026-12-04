"""SQLAlchemy модельдері (кестелер мен байланыстар).

Байланыстар:
  * User      1 --- 1 Volunteer     (volunteers.user_id, UNIQUE: бір аккаунт = бір профиль)
  * User      1 --- N Report        (reports.owner_id: report-ты кім жасады)
  * Volunteer 1 --- N Report        (report.assigned_volunteer_id, one-to-many)
  * Volunteer N --- N Event         (registrations кестесі арқылы, many-to-many)
"""
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import (Boolean, CheckConstraint, Date, DateTime, Float,
                        ForeignKey, Integer, String, Text, true)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """Аккаунт. Құпиясөз ешқашан plain text болып сақталмайды (bcrypt хэш)."""
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('user', 'admin')", name="role_valid"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    username: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(
        String(10), nullable=False, default="user", server_default="user")
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=true())
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow)


class Volunteer(Base):
    __tablename__ = "volunteers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    country: Mapped[str] = mapped_column(String(80), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    skills: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    # Профиль иесі (бір user -> бір волонтер профилі). NULL = ескі/иесіз профиль.
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), unique=True, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow)

    # one-to-many: волонтерге тағайындалған report-тар
    reports: Mapped[list["Report"]] = relationship(back_populates="volunteer")
    # many-to-many (association object): волонтер өшсе, тіркеулері де өшеді
    registrations: Mapped[list["Registration"]] = relationship(
        back_populates="volunteer", cascade="all, delete-orphan")


class Report(Base):
    __tablename__ = "reports"
    __table_args__ = (
        CheckConstraint("status IN ('Open', 'In Progress', 'Resolved')",
                        name="status_valid"),
        CheckConstraint("category IN ('Waste', 'Air', 'Water', 'Green space', 'Other')",
                        name="category_valid"),
        CheckConstraint("lat IS NULL OR (lat BETWEEN -90 AND 90)", name="lat_range"),
        CheckConstraint("lng IS NULL OR (lng BETWEEN -180 AND 180)", name="lng_range"),
        CheckConstraint(
            "(lat IS NULL AND lng IS NULL) OR (lat IS NOT NULL AND lng IS NOT NULL)",
            name="coords_together"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(30), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    country: Mapped[str] = mapped_column(String(80), nullable=False)
    lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="Open", index=True)
    assigned_volunteer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("volunteers.id", ondelete="SET NULL"), nullable=True, index=True)
    # Report иесі (resource ownership): өзгертуге/өшіруге тек иесі немесе admin.
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True)

    volunteer: Mapped[Optional["Volunteer"]] = relationship(back_populates="reports")


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint("capacity >= 1", name="capacity_positive"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    country: Mapped[str] = mapped_column(String(80), nullable=False)
    event_date: Mapped[date] = mapped_column(Date, nullable=False)
    lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=20)

    registrations: Mapped[list["Registration"]] = relationship(
        back_populates="event", cascade="all, delete-orphan")


class Registration(Base):
    """Volunteer <-> Event байланыс кестесі. (event_id, volunteer_id) бірегей."""
    __tablename__ = "registrations"

    event_id: Mapped[int] = mapped_column(
        ForeignKey("events.id", ondelete="CASCADE"), primary_key=True)
    volunteer_id: Mapped[int] = mapped_column(
        ForeignKey("volunteers.id", ondelete="CASCADE"), primary_key=True, index=True)
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow)

    event: Mapped["Event"] = relationship(back_populates="registrations")
    volunteer: Mapped["Volunteer"] = relationship(back_populates="registrations")
