# Company Brain — MCP Server

An [MCP](https://modelcontextprotocol.io) server (stdio transport) that exposes the
Company Brain knowledge graph to AI agents. It is a thin, typed proxy over the
`brain-ai` FastAPI service — it holds no database connection of its own.

## Tools

| Tool | Purpose | brain-ai endpoint |
|---|---|---|
| `search_brain` | Semantic search → ranked nodes | `POST /search` |
| `ask_brain` | Grounded natural-language answer + source ids | `POST /ask` |
| `get_entity_context` | Look up a node by name + its neighbors/edges | `POST /entity` |
| `who_knows_about` | Rank people connected to a topic | `POST /who-knows` |

All tool inputs are validated with zod. Failures (brain-ai unreachable, HTTP error,
unexpected response shape) are returned as structured tool errors
(`isError: true`) — the server never crashes the session.

## Prerequisites

- Node.js 22+
- A running `brain-ai` instance (default `http://localhost:8000`). Override with the
  `BRAIN_AI_URL` environment variable.

## Build

```sh
cd services/mcp-server
npm install
npm run build      # compiles to dist/
```

Other scripts: `npm run dev` (run from source via tsx), `npm test` (vitest),
`npm run lint`, `npm run typecheck`.

## Add to Claude Desktop (stdio)

Edit `claude_desktop_config.json`:

- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

Add a `company-brain` entry under `mcpServers` (use the absolute path to the built
`dist/index.js`):

```json
{
  "mcpServers": {
    "company-brain": {
      "command": "node",
      "args": ["C:\\Users\\Kenneth\\Documents\\company-brain\\services\\mcp-server\\dist\\index.js"],
      "env": {
        "BRAIN_AI_URL": "http://localhost:8000"
      }
    }
  }
}
```

Then fully restart Claude Desktop. The four tools appear under the 🔌 (tools) menu.
Make sure `brain-ai` is running first, or tool calls will return a structured
"Cannot reach brain-ai" error.

### Notes

- stdio uses **stdout** as the protocol channel; this server logs only to stderr.
- `BRAIN_AI_URL` is validated at startup (must be a valid URL); a trailing slash is
  stripped automatically.
