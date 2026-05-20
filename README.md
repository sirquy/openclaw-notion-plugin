# OpenClaw Notion Plugin

OpenClaw plugin that adds Notion workspace tools for agents.

## Features

- Search pages/data sources visible to your Notion integration
- Retrieve pages
- Retrieve databases/data sources
- Query data sources
- Create/update pages
- Append/list block children

## Tools

| Tool | Purpose |
|---|---|
| `notion_search` | Search visible Notion pages/data sources |
| `notion_get_page` | Retrieve a page by id |
| `notion_get_database` | Retrieve legacy database metadata by id |
| `notion_get_data_source` | Retrieve data source metadata by id |
| `notion_query_database` | Query a data source by id |
| `notion_create_page` | Create a page under page/database/data source parent |
| `notion_update_page` | Update page properties or archive/restore |
| `notion_append_blocks` | Append blocks to page/block |
| `notion_list_block_children` | List children of page/block |

## Install from local checkout

```bash
git clone https://github.com/sirquy/openclaw-notion-plugin.git openclaw-notion-plugin
cd openclaw-notion-plugin
npm install
npm run typecheck
openclaw plugins install -l .
openclaw gateway restart
```

## Configure

Use an internal integration token, OAuth access token, or personal access token.
The integration can only access pages/databases explicitly shared with it.

Config example:

```json5
{
  plugins: {
    entries: {
      notion: {
        enabled: true,
        config: {
          token: "ntn_xxx",
          notionVersion: "2025-09-03"
        }
      }
    }
  }
}
```

Environment fallback is also supported:

```bash
export NOTION_TOKEN=secret_xxx
export NOTION_VERSION=2025-09-03
```

## Notion setup

1. Create a Notion integration/token.
2. Share target pages/data sources with that integration.
3. Configure token in OpenClaw.
4. Restart the OpenClaw Gateway.
5. Ask the agent to use `notion_search` or another Notion tool.

## Notes

- Notion API is permission-scoped. Missing pages usually mean the integration was not invited/shared.
- `notion_query_database` uses the modern data source query endpoint under the hood.
- Write tools are intentionally explicit: create/update/append require raw Notion-shaped JSON.

## Development

```bash
npm install
npm run typecheck
```

## License

MIT
