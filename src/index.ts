import { Client } from '@notionhq/client';
import { Type } from '@sinclair/typebox';
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry';
import type { AnyAgentTool, OpenClawPluginToolContext } from 'openclaw/plugin-sdk/plugin-entry';

type PluginConfig = {
  token?: string;
  notionVersion?: string;
};

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  details: unknown;
};

function result(payload: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    details: payload,
  };
}

function fail(message: string, details: Record<string, unknown> = {}): ToolResult {
  return result({ status: 'failed', error: message, ...details });
}

function pluginConfig(ctx: OpenClawPluginToolContext): PluginConfig {
  const entries = ctx.runtimeConfig?.plugins?.entries ?? ctx.config?.plugins?.entries;
  const raw = entries && typeof entries === 'object' ? (entries as Record<string, unknown>)['notion'] : undefined;
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    if (record.config && typeof record.config === 'object') return record.config as PluginConfig;
  }
  return {};
}

function getToken(config: PluginConfig): string {
  const token = config.token || process.env.NOTION_TOKEN || process.env.NOTION_API_KEY;
  if (!token) throw new Error('Notion token is required. Configure plugin config.token or NOTION_TOKEN.');
  return token;
}

function notionClient(config: PluginConfig) {
  return new Client({
    auth: getToken(config),
    notionVersion: config.notionVersion || process.env.NOTION_VERSION || '2022-06-28',
  });
}

function rec(params: unknown): Record<string, unknown> {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return {};
  return params as Record<string, unknown>;
}

function str(params: Record<string, unknown>, key: string, required = false): string | undefined {
  const value = params[key];
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (required) throw new Error(`${key} is required`);
  return undefined;
}

function num(params: Record<string, unknown>, key: string, fallback: number): number {
  const value = params[key];
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(1, Math.min(100, Math.trunc(value)));
  return fallback;
}

function obj(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function arr(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function createTools(ctx: OpenClawPluginToolContext): AnyAgentTool[] {
  const cfg = pluginConfig(ctx);
  const client = () => notionClient(cfg);
  const blockSchema = Type.Object({ object: Type.Optional(Type.Literal('block')), type: Type.String() }, { additionalProperties: true });

  return [
    {
      name: 'notion_search',
      label: 'Search Notion',
      description: 'Search Notion pages or databases visible to the configured integration.',
      parameters: Type.Object({
        query: Type.Optional(Type.String()),
        filterType: Type.Optional(Type.Union([Type.Literal('page'), Type.Literal('data_source')])),
        pageSize: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
        startCursor: Type.Optional(Type.String()),
      }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          const response = await client().search({
            query: str(p, 'query'),
            filter: str(p, 'filterType') ? { property: 'object', value: str(p, 'filterType') as 'page' | 'data_source' } : undefined,
            page_size: num(p, 'pageSize', 20),
            start_cursor: str(p, 'startCursor'),
          });
          return result(response);
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },
    {
      name: 'notion_get_page',
      label: 'Get Notion page',
      description: 'Retrieve a Notion page by page id.',
      parameters: Type.Object({ pageId: Type.String() }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().pages.retrieve({ page_id: str(p, 'pageId', true)! }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },
    {
      name: 'notion_get_database',
      label: 'Get Notion database',
      description: 'Retrieve a Notion database by database id. For newer Notion workspaces, prefer notion_get_data_source when applicable.',
      parameters: Type.Object({ databaseId: Type.String() }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().databases.retrieve({ database_id: str(p, 'databaseId', true)! }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },

    {
      name: 'notion_get_data_source',
      label: 'Get Notion data source',
      description: 'Retrieve a Notion data source by data source id.',
      parameters: Type.Object({ dataSourceId: Type.String() }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().dataSources.retrieve({ data_source_id: str(p, 'dataSourceId', true)! }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },

    {
      name: 'notion_query_database',
      label: 'Query Notion database',
      description: 'Query a Notion database with optional raw Notion filter/sorts JSON.',
      parameters: Type.Object({
        databaseId: Type.String(),
        filter: Type.Optional(Type.Any()),
        sorts: Type.Optional(Type.Array(Type.Any())),
        pageSize: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
        startCursor: Type.Optional(Type.String()),
      }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().dataSources.query({
            data_source_id: str(p, 'databaseId', true)!,
            filter: obj(p.filter) as never,
            sorts: arr(p.sorts) as never,
            page_size: num(p, 'pageSize', 20),
            start_cursor: str(p, 'startCursor'),
          }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },
    {
      name: 'notion_create_page',
      label: 'Create Notion page',
      description: 'Create a Notion page under a parent page or database. Pass raw Notion properties/children JSON.',
      parameters: Type.Object({
        parent: Type.Any(),
        properties: Type.Optional(Type.Any()),
        children: Type.Optional(Type.Array(blockSchema)),
        icon: Type.Optional(Type.Any()),
        cover: Type.Optional(Type.Any()),
      }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().pages.create({
            parent: p.parent as never,
            properties: (p.properties ?? {}) as never,
            children: arr(p.children) as never,
            icon: p.icon as never,
            cover: p.cover as never,
          }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },
    {
      name: 'notion_update_page',
      label: 'Update Notion page',
      description: 'Update Notion page properties or archive/restore a page.',
      parameters: Type.Object({
        pageId: Type.String(),
        properties: Type.Optional(Type.Any()),
        archived: Type.Optional(Type.Boolean()),
        icon: Type.Optional(Type.Any()),
        cover: Type.Optional(Type.Any()),
      }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().pages.update({
            page_id: str(p, 'pageId', true)!,
            properties: obj(p.properties) as never,
            archived: typeof p.archived === 'boolean' ? p.archived : undefined,
            icon: p.icon as never,
            cover: p.cover as never,
          }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },
    {
      name: 'notion_append_blocks',
      label: 'Append Notion blocks',
      description: 'Append child blocks to a Notion page or block.',
      parameters: Type.Object({
        blockId: Type.String(),
        children: Type.Array(blockSchema, { minItems: 1, maxItems: 100 }),
      }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().blocks.children.append({ block_id: str(p, 'blockId', true)!, children: arr(p.children) as never }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },
    {
      name: 'notion_list_block_children',
      label: 'List Notion block children',
      description: 'List child blocks for a Notion page or block.',
      parameters: Type.Object({
        blockId: Type.String(),
        pageSize: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
        startCursor: Type.Optional(Type.String()),
      }),
      async execute(_id: string, params: unknown) {
        try {
          const p = rec(params);
          return result(await client().blocks.children.list({
            block_id: str(p, 'blockId', true)!,
            page_size: num(p, 'pageSize', 50),
            start_cursor: str(p, 'startCursor'),
          }));
        } catch (error) {
          return fail(error instanceof Error ? error.message : String(error));
        }
      },
    },
  ];
}

export default definePluginEntry({
  id: 'openclaw-notion-plugin',
  name: 'Notion Plugin',
  description: 'Adds Notion workspace tools for pages, databases, search, and blocks.',
  register(api: import('openclaw/plugin-sdk/plugin-entry').OpenClawPluginApi) {
    api.registerTool((ctx: OpenClawPluginToolContext) => createTools(ctx), { names: [
      'notion_search',
      'notion_get_page',
      'notion_get_database',
      'notion_get_data_source',
      'notion_query_database',
      'notion_create_page',
      'notion_update_page',
      'notion_append_blocks',
      'notion_list_block_children',
    ] });
  },
});
