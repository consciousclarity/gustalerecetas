# @gustale/mcp

The official **read-only** MCP (Model Context Protocol) server for [Gustale](https://gustale.com), the geo-located encyclopedia of dishes and ingredients.

It answers questions about Gustale's dishes from the **published Open Data v1 artefacts** — a SQLite snapshot and a JSON manifest. It never connects to a database, never asks for credentials, and never writes anything.

## What it is

An MCP server that lets an AI assistant answer questions like:

- "What is phở, and where does it come from?"
- "How do laksa and tom yum differ?"
- "What is the evidence for this dish's journey?"
- "Is this claim settled, or is it still being researched?"

Every answer carries its **attribution**, its **licence**, and — where Gustale's own research is still open — an explicit statement that the claim is **not settled**.

## Install

```bash
pnpm add -g @gustale/mcp
```

Or run it without installing:

```bash
npx @gustale/mcp
```

Requires **Node 22.5 or later** (it uses the built-in `node:sqlite`). No native modules, no compiler, no database.

## Client setup

### Claude Desktop

`claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "gustale": {
      "command": "npx",
      "args": ["-y", "@gustale/mcp"]
    }
  }
}
```

### Cursor

`.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "gustale": {
      "command": "npx",
      "args": ["-y", "@gustale/mcp"]
    }
  }
}
```

### Antigravity, or any other client that takes a JSON config

```json
{
  "mcpServers": {
    "gustale": {
      "command": "npx",
      "args": ["-y", "@gustale/mcp"],
      "env": {
        "GUSTALE_OPEN_DATA_URL": "https://gustale.com/open-data/v1"
      }
    }
  }
}
```

## How it gets the data

**Remote mode (the default).** The server fetches `dataset.json` from `https://gustale.com/open-data/v1/`, compares the build id and the SQLite file's SHA-256 against the cached copy, and downloads the file only when it is missing or has changed. The digest is verified **before** the file is put in place, so a corrupted or tampered download is refused rather than used. The cache is then reused, so the server works offline afterwards.

**Local mode.** Point `--db` at a copy of `gustale-open-data-v1.sqlite` and the server makes **no network call at all**. This is how CI tests it and how an offline self-hoster runs it.

| Flag | Environment variable | Default |
| --- | --- | --- |
| `--db <path>` | `GUSTALE_MCP_DB` | — |
| `--manifest <path>` | — | — |
| `--base-url <url>` | `GUSTALE_OPEN_DATA_URL` | `https://gustale.com/open-data/v1` |
| `--cache-dir <path>` | `GUSTALE_MCP_CACHE_DIR` | `$XDG_CACHE_HOME/gustale-mcp` or `~/.cache/gustale-mcp` |
| `--help` | — | — |
| `--version` | — | — |

## The tools

| Tool | What it answers |
| --- | --- |
| `search_dishes` | Find dishes by name, description or any name a dish goes by — including endonyms, so `shakshouka` finds `shakshuka`. The index folds diacritics, so `pho` finds `Phở`. |
| `get_dish` | The full record: names in every language, cuisines, families, categories, place associations, ingredients, anatomy, culture items, venues, journey beats and movements, and media. |
| `get_lineage` | A dish's lineage: the lines it descends from, the relations in **both** directions, and its journey beats with their date precision. |
| `compare_dishes` | Two dishes side by side: shared and separate ingredients, cuisines, families, categories, chronological spans, and each side's citations. |
| `get_sources_for_dish` | The evidence: every claim, its source, the stance, the locator, the excerpt — and a separate list of the claims that are **not settled**. |
| `get_sourcing_difficulty` | A dish's ingredient profile, for a named region or country. |

And one resource, `gustale://dataset/manifest`, which exposes the build id, the licences, the counts and the export's exclusions.

## What it will not do

These are deliberate, and they are the point.

- **It will not present an unfinished claim as a settled one.** A claim whose review status is `research_pending` comes back in a separate `unverifiedClaims` list, with its status intact. It is not in the main claim list unless you ask for it.
- **It will not infer one dish from another.** `compare_dishes` separates *documented lineage* from *parallel evolution*. Shared ingredients are **never** read as descent. The answer says so explicitly.
- **It will not invent a difficulty score.** Open Data v1 publishes a dish's ingredients but not their availability, price band or supply, so `get_sourcing_difficulty` returns the ingredient profile and an explicit coverage note instead of a number it cannot support.
- **It will not date what is not dated.** A journey beat with no date anchor is reported as undated, not guessed at.
- **It will not relicense an image.** Each image keeps its own licence and credit, verbatim. An AI-generated illustration is marked as one and is never presented as CC-BY-SA.
- **It will not write anything.** The database is opened read-only. There is no write path.

## Licence

| What | Licence |
| --- | --- |
| The **content** (the dishes, the research, the text) | CC-BY-SA-4.0 |
| The **code** (this server) | AGPL-3.0 |
| The **media** (each image) | **Per item.** Check the image's own licence and credit — an AI-generated illustration is not CC-BY-SA. |

Every tool result carries this attribution, so a downstream assistant attributes Gustale rather than presenting the answer as its own.

## Development

```bash
pnpm --filter @gustale/mcp run build      # build dist/
pnpm --filter @gustale/mcp run typecheck  # tsc --noEmit
pnpm --filter @gustale/mcp run lint       # biome
pnpm --filter @gustale/mcp run test       # vitest
```

The test suite is offline. Its fixture is built by the **real** Open Data v1 exporter (`scripts/export-open-data.py`'s own `write_sqlite`), so the schema-parity guard asks the published export whether every table, view and column the queries name is really there — and fails if the export and this server have drifted apart.

There is also a live smoke test, which is **not** part of CI:

```bash
cd packages/mcp && node scripts/live-smoke.mjs
```

It runs the built server against the real published artefacts and calls all six tools.
