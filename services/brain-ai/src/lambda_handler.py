"""AWS Lambda entry for brain-ai (container image + Mangum ASGI adapter).

Secrets are fetched from SSM into os.environ BEFORE src.main is imported, so the
pydantic Settings validation (which runs at import of src.env) sees them and
still fail-fasts on anything missing. Order matters — do not reorder these.
"""

from __future__ import annotations

from src.secrets import load_secrets_into_env

load_secrets_into_env()

from src.main import app  # noqa: E402  (must import AFTER secrets are loaded)
from mangum import Mangum  # noqa: E402

handler = Mangum(app)
