from __future__ import annotations

from fastapi import FastAPI
from pydantic import BaseModel, Field

from src.embedder import VoyageEmbedder
from src.env import settings
from src.graph import EntityContext, PersonRank
from src.graph import get_entity_context as do_entity
from src.graph import who_knows_about as do_who_knows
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


class EntityRequest(BaseModel):
    name: str


class WhoKnowsRequest(BaseModel):
    topic: str
    limit: int = Field(default=5, ge=1, le=20)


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


@app.post("/entity", response_model=EntityContext)
def entity_endpoint(req: EntityRequest) -> EntityContext:
    return do_entity(req.name, settings.DATABASE_URL)


@app.post("/who-knows", response_model=list[PersonRank])
def who_knows_endpoint(req: WhoKnowsRequest) -> list[PersonRank]:
    return do_who_knows(req.topic, _embedder, settings.DATABASE_URL, req.limit)
