"""Бастапқы іс-шаралар (демо деректер). Қайта іске қосса, қайталамайды.

Іске қосу:  python -m app.seed
"""
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import config
from app.database import SessionLocal
from app.models import Event, Report, User
from app.schemas import Role, UserRegister
from app.services import auth_service

SAMPLES = [
    ("Almaty Park Cleanup", "A community cleanup and waste-sorting day.",
     "Almaty", "Kazakhstan", 9, 43.2389, 76.8897, 20),
    ("Tree Planting Weekend", "Plant native trees with local volunteers.",
     "Almaty", "Kazakhstan", 16, 43.2250, 76.9560, 15),
    ("Global Climate Meetup", "Share ideas for a cleaner neighbourhood.",
     "New York", "United States", 23, 40.7128, -74.0060, 50),
]


def seed_events(db: Session) -> int:
    if db.scalar(select(Event.id).limit(1)) is not None:
        return 0
    for title, desc, city, country, days, lat, lng, cap in SAMPLES:
        db.add(Event(title=title, description=desc, city=city, country=country,
                     event_date=date.today() + timedelta(days=days),
                     lat=lat, lng=lng, capacity=cap))
    db.commit()
    return len(SAMPLES)


REPORT_SAMPLES = [
    ("Plastic waste near the river", "Bottles and bags along the Esentai riverbank.",
     "Waste", "Almaty", "Kazakhstan", 43.2187, 76.9286),
    ("Smog over the city centre", "Heavy smog in the morning, hard to breathe.",
     "Air", "Almaty", "Kazakhstan", 43.2567, 76.9286),
    ("Broken trees in the park", "Several young trees were damaged after the storm.",
     "Green space", "Almaty", "Kazakhstan", 43.2330, 76.9570),
]


def seed_reports(db: Session) -> int:
    """Карта бос болмас үшін демо хабарламалар (кесте бос болса ғана)."""
    if db.scalar(select(Report.id).limit(1)) is not None:
        return 0
    for title, desc, cat, city, country, lat, lng in REPORT_SAMPLES:
        db.add(Report(title=title, description=desc, category=cat, city=city,
                      country=country, lat=lat, lng=lng, status="Open"))
    db.commit()
    return len(REPORT_SAMPLES)


def seed_admin(db: Session) -> bool:
    """ADMIN_EMAIL / ADMIN_USERNAME / ADMIN_PASSWORD (.env) бойынша бастапқы админ жасайды.
    Құпиясөз кодта жазылмайды; айнымалылар берілмесе өткізіп жібереді."""
    if not config.ADMIN_EMAIL or not config.ADMIN_PASSWORD:
        print("ADMIN_EMAIL / ADMIN_PASSWORD are not set - admin was not created.")
        return False
    exists = db.scalar(select(User.id).where(
        (User.email == config.ADMIN_EMAIL.lower())
        | (User.username == config.ADMIN_USERNAME.lower())))
    if exists:
        return False
    auth_service.register_user(
        db, UserRegister(email=config.ADMIN_EMAIL, username=config.ADMIN_USERNAME,
                         password=config.ADMIN_PASSWORD), role=Role.admin)
    return True


if __name__ == "__main__":
    with SessionLocal() as session:
        print(f"Seeded {seed_events(session)} events.")
        print(f"Seeded {seed_reports(session)} reports.")
        print("Admin created." if seed_admin(session) else "Admin: nothing to do.")
