from __future__ import annotations

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from src.embedder import EmbedBusyError, VoyageEmbedder
from src.env import settings
from src.graph import EntityContext, PersonRank
from src.graph import get_entity_context as do_entity
from src.graph import who_knows_about as do_who_knows
from src.node_embed import embed_nodes as do_embed_nodes
from src.rag import AnswerResponse, LLMBusyError
from src.rag import answer as do_answer
from src.rag import AnthropicLLM
from src.search import SearchResult
from src.search import search as do_search
from src.stats import RecentNode, StatsResponse
from src.stats import get_recent as do_recent
from src.stats import get_stats as do_stats

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)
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
    relation: str | None = Field(default=None)


class EmbedNodeRequest(BaseModel):
    node_ids: list[str] = Field(min_length=1)


class EmbedNodeResponse(BaseModel):
    embedded: int


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


_BUSY_RESPONSE = JSONResponse(
    status_code=503,
    content={"detail": "AI service busy, try again"},
)


@app.post("/search", response_model=list[SearchResult])
def search_endpoint(req: SearchRequest) -> list[SearchResult] | JSONResponse:
    try:
        return do_search(req.query, req.top_k, _embedder, settings.DATABASE_URL)
    except EmbedBusyError:
        return _BUSY_RESPONSE


@app.post("/ask", response_model=AnswerResponse)
def ask_endpoint(req: AskRequest) -> AnswerResponse | JSONResponse:
    try:
        return do_answer(
            req.question, _embedder, _llm, settings.DATABASE_URL, req.top_k
        )
    except (LLMBusyError, EmbedBusyError):
        return _BUSY_RESPONSE


@app.post("/entity", response_model=EntityContext)
def entity_endpoint(req: EntityRequest) -> EntityContext:
    return do_entity(req.name, settings.DATABASE_URL)


@app.post("/who-knows", response_model=list[PersonRank])
def who_knows_endpoint(req: WhoKnowsRequest) -> list[PersonRank] | JSONResponse:
    try:
        return do_who_knows(
            req.topic,
            _embedder,
            settings.DATABASE_URL,
            req.limit,
            relation=req.relation,
        )
    except EmbedBusyError:
        return _BUSY_RESPONSE


@app.post("/embed-node", response_model=EmbedNodeResponse)
def embed_node_endpoint(req: EmbedNodeRequest) -> EmbedNodeResponse | JSONResponse:
    try:
        count = do_embed_nodes(req.node_ids, _embedder, settings.DATABASE_URL)
        return EmbedNodeResponse(embedded=count)
    except EmbedBusyError:
        return _BUSY_RESPONSE


@app.get("/stats", response_model=StatsResponse)
def stats_endpoint(
    stale_days: int = Query(default=14, ge=1, le=365),
) -> StatsResponse:
    return do_stats(settings.DATABASE_URL, stale_days)


@app.get("/recent", response_model=list[RecentNode])
def recent_endpoint(limit: int = Query(default=20, ge=1, le=100)) -> list[RecentNode]:
    return do_recent(settings.DATABASE_URL, limit)
