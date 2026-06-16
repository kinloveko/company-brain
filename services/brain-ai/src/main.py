from __future__ import annotations

from fastapi import FastAPI
from pydantic import BaseModel, Field

from src.embedder import VoyageEmbedder
from src.env import settings
from src.search import SearchResult
from src.search import search as do_search

app = FastAPI()
_embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)


class SearchRequest(BaseModel):
    query: str
    top_k: int = Field(default=5, ge=1, le=50)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/search", response_model=list[SearchResult])
def search_endpoint(req: SearchRequest) -> list[SearchResult]:
    return do_search(req.query, req.top_k, _embedder, settings.DATABASE_URL)
