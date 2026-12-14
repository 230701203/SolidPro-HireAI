"""Is the database at the newest Alembic revision? Used at start-up and by /api/health."""
import logging
from pathlib import Path

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory

logger = logging.getLogger("hireai")
_BACKEND = Path(__file__).resolve().parents[2]


def schema_state(connection) -> tuple[str, str | None, str | None]:
    """("ok" | "outdated" | "unknown", current revision, newest revision)."""
    try:
        cfg = Config(str(_BACKEND / "alembic.ini"))
        cfg.set_main_option("script_location", str(_BACKEND / "migrations"))
        heads = ScriptDirectory.from_config(cfg).get_heads()
        current = MigrationContext.configure(connection).get_current_heads()
        head = heads[0] if heads else None
        cur = current[0] if current else None
        return ("ok" if set(heads) == set(current) else "outdated"), cur, head
    except Exception:  # pragma: no cover - never block start-up on the check itself
        logger.exception("Could not compare the database revision")
        return "unknown", None, None


def warn_if_outdated(connection) -> None:
    state, cur, head = schema_state(connection)
    if state == "outdated":
        logger.error(
            "DATABASE IS OUT OF DATE (at %s, application expects %s). Pages that use newer columns will fail. "
            "Run `alembic upgrade head` in the backend folder and restart.", cur or "no revision", head,
        )
