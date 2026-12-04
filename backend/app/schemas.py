"""Pydantic схемалары: сұраныс валидациясы мен жауап форматы."""
from datetime import date, datetime
from enum import Enum
from typing import Optional

from pydantic import (BaseModel, ConfigDict, EmailStr, Field, field_validator,
                      model_validator)


# ---------- Enums ----------
class Category(str, Enum):
    waste = "Waste"
    air = "Air"
    water = "Water"
    green = "Green space"
    other = "Other"


class ReportStatus(str, Enum):
    open = "Open"
    in_progress = "In Progress"
    resolved = "Resolved"


class Role(str, Enum):
    user = "user"
    admin = "admin"


# ---------- Auth / Users ----------
class UserRegister(BaseModel):
    """Тіркелу деректері. Рөл клиенттен алынбайды (әрқашан 'user')."""
    email: EmailStr
    username: str = Field(min_length=3, max_length=30,
                          pattern=r"^[A-Za-z0-9_]+$",
                          description="Latin letters, digits and underscore")
    password: str = Field(min_length=8, max_length=72)

    @field_validator("username")
    @classmethod
    def lower_username(cls, v: str) -> str:
        return v.lower()

    @field_validator("password")
    @classmethod
    def strong_password(cls, v: str) -> str:
        if len(v.encode("utf-8")) > 72:  # bcrypt шегі: 72 байт
            raise ValueError("Password must be at most 72 bytes long")
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one letter and one digit")
        return v


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    username: str
    role: Role
    is_active: bool
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class RoleUpdate(BaseModel):
    role: Role


# ---------- Volunteers ----------
class VolunteerCreate(BaseModel):
    """Email аккаунттан алынады (user.email), сондықтан бұл жерде жоқ."""
    name: str = Field(min_length=2, max_length=80)
    country: str = Field(min_length=2, max_length=80)
    city: str = Field(min_length=2, max_length=80)
    skills: str = Field(default="", max_length=300)


class VolunteerUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    country: Optional[str] = Field(default=None, min_length=2, max_length=80)
    city: Optional[str] = Field(default=None, min_length=2, max_length=80)
    skills: Optional[str] = Field(default=None, max_length=300)


class VolunteerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    country: str
    city: str
    skills: str
    user_id: Optional[int] = None
    created_at: datetime


class VolunteerDetail(VolunteerOut):
    active_reports: list[int]
    events: list[int]


# ---------- Reports ----------
class ReportCreate(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=5, max_length=1000)
    category: Category
    city: str = Field(min_length=2, max_length=80)
    country: str = Field(min_length=2, max_length=80)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def coords_together(self):
        if (self.lat is None) != (self.lng is None):
            raise ValueError("lat and lng must be provided together")
        return self


class ReportUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=120)
    description: Optional[str] = Field(default=None, min_length=5, max_length=1000)
    category: Optional[Category] = None


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str
    category: Category
    city: str
    country: str
    lat: Optional[float]
    lng: Optional[float]
    status: ReportStatus
    assigned_volunteer_id: Optional[int]
    owner_id: Optional[int] = None
    created_at: datetime
    resolved_at: Optional[datetime]


class AssignRequest(BaseModel):
    volunteer_id: int = Field(gt=0)


# ---------- Events ----------
class EventCreate(BaseModel):
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=5, max_length=1000)
    city: str = Field(min_length=2, max_length=80)
    country: str = Field(min_length=2, max_length=80)
    event_date: date
    capacity: int = Field(default=20, ge=1, le=500)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)


class EventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=120)
    description: Optional[str] = Field(default=None, min_length=5, max_length=1000)
    event_date: Optional[date] = None
    capacity: Optional[int] = Field(default=None, ge=1, le=500)


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    description: str
    city: str
    country: str
    event_date: date
    lat: Optional[float]
    lng: Optional[float]
    capacity: int
    registered_count: int
    spots_left: int


class RegistrationRequest(BaseModel):
    volunteer_id: int = Field(gt=0)


class RegistrationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    event_id: int
    volunteer_id: int
    registered_at: datetime
    message: str


class StatsOut(BaseModel):
    reports_total: int
    reports_by_status: dict[str, int]
    volunteers_total: int
    events_total: int
    registrations_total: int
