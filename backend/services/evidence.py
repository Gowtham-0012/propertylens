"""Private, expiring SQLite store separate from synced project files."""
import os
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from sqlalchemy import CheckConstraint, Index, UniqueConstraint, select, update, ForeignKey, create_engine, delete, event, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

root = Path(os.getenv("PROPERTYLENS_DATA_DIR") or
            (Path(os.getenv("LOCALAPPDATA") or Path.home()) / "PropertyLens")).expanduser().resolve()
if root.is_relative_to(Path(__file__).resolve().parents[2]):
    raise RuntimeError("Private storage must be outside the project")
engine = create_engine(f"sqlite:///{root.as_posix()}/evidence.sqlite3", hide_parameters=True)
TTL = 24 * 3600


@event.listens_for(engine, "connect")
def configure(connection, _):
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA secure_delete=ON")


class Base(DeclarativeBase):
    pass


class Account(Base):
    __tablename__ = "accounts"
    id: Mapped[str] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(unique=True)
    salt: Mapped[bytes]
    password_hash: Mapped[str]
    created: Mapped[float]


class Login(Base):
    __tablename__ = "sessions"
    id: Mapped[str] = mapped_column(primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("accounts.id"), index=True)
    expires: Mapped[float] = mapped_column(index=True)


class Saved(Base):
    __tablename__ = "saved_assessments"
    __table_args__ = (UniqueConstraint("owner_id", "client_id"),
                      CheckConstraint("step BETWEEN 1 AND 5"),
                      Index("library_by_owner", "owner_id", "archived", "modified"))
    assessment_id: Mapped[str] = mapped_column(ForeignKey("drafts.id", ondelete="CASCADE"), primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("accounts.id"))
    client_id: Mapped[str]
    created: Mapped[float]
    modified: Mapped[float]
    archived: Mapped[bool] = mapped_column(default=False)
    address: Mapped[str] = mapped_column(default="")
    location: Mapped[str] = mapped_column(default="{}")
    step: Mapped[int] = mapped_column(default=1)
    revision: Mapped[int] = mapped_column(default=1)
    number: Mapped[int] = mapped_column(default=0)
    state: Mapped[str] = mapped_column(default="Draft")
    report_id: Mapped[str | None] = mapped_column(index=True)
    coverage: Mapped[float | None]
    defects: Mapped[int | None]


class Version(Base):
    __tablename__ = "report_versions"
    assessment_id: Mapped[str] = mapped_column(ForeignKey("saved_assessments.assessment_id", ondelete="CASCADE"), primary_key=True)
    number: Mapped[int] = mapped_column(primary_key=True)
    created: Mapped[float]
    reason: Mapped[str]
    document: Mapped[str]


class Retained(Base):
    __tablename__ = "retained_evidence"
    assessment_id: Mapped[str] = mapped_column(ForeignKey("saved_assessments.assessment_id", ondelete="CASCADE"), primary_key=True)
    photo_id: Mapped[str] = mapped_column(primary_key=True)
    image: Mapped[bytes]
    thumbnail: Mapped[bytes]


class Draft(Base):
    __tablename__ = "drafts"
    id: Mapped[str] = mapped_column(primary_key=True)
    secret_hash: Mapped[str]
    touched: Mapped[float]
    sequence: Mapped[int] = mapped_column(default=0)


class Photo(Base):
    __tablename__ = "photos"
    id: Mapped[str] = mapped_column(primary_key=True)
    assessment_id: Mapped[str] = mapped_column(ForeignKey("drafts.id", ondelete="CASCADE"), index=True)
    evidence_id: Mapped[str]
    name: Mapped[str]
    original_size: Mapped[int]
    original_width: Mapped[int]
    original_height: Mapped[int]
    original_mime: Mapped[str]
    size: Mapped[int]
    width: Mapped[int]
    height: Mapped[int]
    mime: Mapped[str]
    status: Mapped[str]
    uploaded_at: Mapped[str]
    category: Mapped[str] = mapped_column(default="Other")
    description: Mapped[str] = mapped_column(default="")
    notes: Mapped[str] = mapped_column(default="")
    digest: Mapped[str]
    image: Mapped[bytes] = mapped_column(deferred=True)
    thumbnail: Mapped[bytes] = mapped_column(deferred=True)

    def metadata_dict(self):
        return {key: getattr(self, key) for key in self.__table__.columns.keys()
                if key not in {"image", "thumbnail", "digest"}}


class Analysis(Base):
    __tablename__ = "analyses"
    assessment_id: Mapped[str] = mapped_column(ForeignKey("drafts.id", ondelete="CASCADE"), primary_key=True)
    version: Mapped[str]
    status: Mapped[str]
    error: Mapped[str | None]
    result: Mapped[str | None]


class Review(Base):
    __tablename__ = "temporary_reviews"
    assessment_id: Mapped[str] = mapped_column(ForeignKey("drafts.id", ondelete="CASCADE"), primary_key=True)
    document: Mapped[str]


def invalidate(db, assessment_id):
    job = db.get(Analysis, assessment_id)
    if job:
        job.version = uuid4().hex
        job.status = "idle" if job.status == "idle" else "outdated"
        job.error = job.result = None


@contextmanager
def transaction():
    with Session(engine) as db, db.begin():
        # Serialize limit checks, sequence allocation and replacement across writers.
        db.execute(text("BEGIN IMMEDIATE"))
        yield db


def cleanup():
    with transaction() as db:
        db.execute(delete(Login).where(Login.expires <= time.time()))
        db.execute(delete(Draft).where(Draft.touched <= time.time() - TTL,
                                       ~Draft.id.in_(select(Saved.assessment_id))))


def initialize():
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    # v1 is the original evidence schema. v2 is strictly additive.
    with engine.begin() as connection:
        connection.exec_driver_sql("BEGIN IMMEDIATE")
        version = connection.exec_driver_sql("PRAGMA user_version").scalar()
        if version > 2:
            raise RuntimeError("Newer PropertyLens database detected.")
        Base.metadata.create_all(connection)
        connection.exec_driver_sql("PRAGMA user_version=2")
    cleanup()
    # The launcher uses one worker. Interrupted jobs require fresh consent.
    with transaction() as db:
        db.execute(update(Analysis).where(Analysis.status.in_(
            ["queued", "analyzing", "retrying", "validating"])).values(
                status="failed", error="Analysis interrupted by server restart. Review before retrying."))
