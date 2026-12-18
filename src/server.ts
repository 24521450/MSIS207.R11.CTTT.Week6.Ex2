import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { z } from 'zod/v4';

export function makeServer(readSource = () => readFile(new URL('../fixture/index.html', import.meta.url), 'utf8')) {
  const mcp = new McpServer({ name: 'week6-qa', version: '1.0.0' });
  mcp.registerTool('assessPageBudget', {
    description: 'Compare QA observations to the local fixture budgets.',
    inputSchema: z.object({
      lcpMs: z.number().nonnegative(), requests: z.number().int().nonnegative(),
      consoleErrors: z.number().int().nonnegative(),
    }).strict(),
    outputSchema: z.object({ passed: z.boolean(), findings: z.array(z.string()) }),
    annotations: { readOnlyHint: true },
  }, ({ lcpMs, requests, consoleErrors }) => {
    if (requests === 0) return {
      isError: true, content: [{ type: 'text', text: 'No page requests observed. Load the fixture first.' }],
    };
    const findings: string[] = [];
    if (lcpMs > 2500) findings.push('Largest contentful paint exceeded 2500 ms.');
    if (requests > 20) findings.push('Resource request count exceeded 20.');
    if (consoleErrors > 0) findings.push('Browser console contains errors.');
    const result = { passed: findings.length === 0, findings };
    return { structuredContent: result, content: [{ type: 'text', text: JSON.stringify(result) }] };
  });
  const sourceSchema = z.object({ html: z.string() });
  mcp.registerTool('inspectCourseSource', {
    description: 'Read the HTML source of the course-directory fixture.',
    inputSchema: z.strictObject({}), outputSchema: sourceSchema,
    annotations: { readOnlyHint: true },
  }, async () => {
    try {
      const result = { html: await readSource() };
      return { structuredContent: result, content: [{ type: 'text', text: result.html }] };
    } catch {
      return { isError: true, content: [{ type: 'text', text: 'The course source is unavailable.' }] };
    }
  });
  return mcp;
}

export function makeHttpServer(readSource?: () => Promise<string>) {
  const handler = toNodeHandler(createMcpHandler(() => makeServer(readSource)));

  return createServer(async (req, res) => {
    const host = '127.0.0.1:' + req.socket.localPort;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host)) {
      res.writeHead(403).end('Forbidden origin or host');
      return;
    }
    if (req.url !== '/mcp') {
      res.writeHead(404).end();
      return;
    }
    try {
      await handler(req, res);
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}

if (process.argv.includes('--http')) {
  const port = Number(process.env.MCP_PORT ?? 3390);
  makeHttpServer().listen(port, '127.0.0.1', () => {
    console.error('QA MCP: http://127.0.0.1:' + port + '/mcp');
  });
} else if (process.argv.includes('--stdio')) {
  await makeServer().connect(new StdioServerTransport());
}
