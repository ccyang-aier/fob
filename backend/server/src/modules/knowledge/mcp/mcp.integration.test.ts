import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { principal } from '@fob/shared/knowledge/contracts';
import { createPermissionsFixture, type PermissionsFixture } from '../permissions/permissions-test-fixture';
import { createKnowledgeMcpRequestHandler } from './server';

const TASK_CLIENT = 'fob-mcp-test';

/** A standards-compliant MCP client over Streamable HTTP against the real handler. */
describe('knowledge mcp streamable http service', () => {
  let fixture: PermissionsFixture;
  let httpServer: Server;
  let endpoint: string;
  let handler: ReturnType<typeof createKnowledgeMcpRequestHandler>;

  beforeAll(async () => {
    fixture = await createPermissionsFixture();
    handler = createKnowledgeMcpRequestHandler({ authenticator: fixture.authenticator, pool: fixture.pool });
    httpServer = createServer((request, response) => void handler(request, response));
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const address = httpServer.address();
    endpoint = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/api/knowledge/${fixture.alpha.id}/mcp`;
  });
  afterAll(async () => {
    expect(fixture.errors).toEqual([]);
    await handler.close();
    httpServer.closeAllConnections?.();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await fixture.close();
  });
  beforeEach(async () => {
    await fixture.resetJobs();
  });

  async function client(scopes: 'read' | 'write' = 'write') {
    const bearer = await fixture.createToken(fixture.reader, scopes === 'write' ? ['read', 'write'] : ['read']);
    const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { authorization: bearer } },
    });
    const connection = new Client({ name: TASK_CLIENT, version: '1.0.0' });
    await connection.connect(transport);
    return { connection, transport };
  }

  test('initialize, tool discovery and a real read call round-trip', async () => {
    const { connection, transport } = await client();
    const tools = await connection.listTools();
    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
      'create_page', 'get_backlinks', 'list_pages', 'query_database', 'read_page', 'search', 'update_properties',
    ]);

    const { pages } = await fixture.tree({ defaultAccess: 'view' });
    await fixture.drain();
    const result = await connection.callTool({ name: 'list_pages', arguments: {} });
    expect(result.isError).toBeFalsy();
    const listed = JSON.parse((result.content as { type: string; text: string }[]).find((item) => item.type === 'text')!.text) as { pages: { pageId: string }[] };
    expect(listed.pages.some((entry) => entry.pageId === pages[0].pageId)).toBe(true);
    await connection.close();
    await transport.close();
  });

  test('unauthenticated and under-scoped clients are refused', async () => {
    const anonymous = new Client({ name: 'anon', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(endpoint));
    await expect(anonymous.connect(transport)).rejects.toThrow();
    await anonymous.close();
    await transport.close().catch(() => undefined);

    const { connection, transport: readTransport } = await client('read');
    const rejected = await connection.callTool({ name: 'update_properties', arguments: { knowledgeBaseId: fixture.alpha.id, pageId: '00000000-0000-4000-8000-000000000000', patch: { title: 'No write' } } });
    expect(rejected.isError).toBe(true);
    await connection.close();
    await readTransport.close();
  });

});
