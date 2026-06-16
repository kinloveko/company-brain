from __future__ import annotations

from fastapi import FastAPI
from pydantic import BaseModel, Field

from src.embedder import VoyageEmbedder
from src.env import settings
from src.rag import AnswerResponse
from src.rag import answer as do_answer
from src.rag import AnthropicLLM
from src.search import SearchResult
from src.search import search as do_search

app = FastAPI()
_embedder = VoyageEmbedder(settings.VOYAGE_API_KEY)
_llm = AnthropicLLM(settings.ANTHROPIC_API_KEY)


class SearchRequest(BaseModel):
    query: str
    top_k: int = Field(default=5, ge=1, le=50)


class AskRequest(BaseModel):
    question: str
    top_k: int = Field(default=5, ge=1, le=50)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/search", response_model=list[SearchResult])
def search_endpoint(req: SearchRequest) -> list[SearchResult]:
    return do_search(req.query, req.top_k, _embedder, settings.DATABASE_URL)


@app.post("/ask", response_model=AnswerResponse)
def ask_endpoint(req: AskRequest) -> AnswerResponse:
    return do_answer(
        req.question, _embedder, _llm, settings.DATABASE_URL, req.top_k
    )
