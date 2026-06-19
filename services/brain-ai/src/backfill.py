from __future__ import annotations

import structlog

from src.embedder import VoyageEmbedder
from src.env import settings
from src.node_embed import embed_nodes

log: structlog.BoundLogger = structlog.get_logger()


def run() -> None:
    embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)
    count = embed_nodes(None, embedder, settings.DATABASE_URL)
    log.info("backfill.done", count=count)


if __name__ == "__main__":
    run()
