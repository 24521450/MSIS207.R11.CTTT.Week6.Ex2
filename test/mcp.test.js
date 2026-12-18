import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { makeHttpServer } from '../dist/server.js';
import { startFixture, applyPatch } from '../dist/fixture.js';

const metadata = { name: 'week6-test', version: '1.0.0' };

async function exercise(client) {
  const list = await client.listTools();
  assert.ok(list.tools.some(tool => tool.name === 'assessPageBudget' && tool.outputSchema));
  assert.ok(list.tools.some(tool => tool.name === 'inspectCourseSource' && tool.outputSchema));
  const source = await client.callTool({ name: 'inspectCourseSource', arguments: {} });
  assert.equal(source.isError, undefined);
  assert.match(source.structuredContent.html, /course-query/);
  const name = 'assessPageBudget';
  const failed = await client.callTool({ name, arguments: { lcpMs: 20, requests: 0, consoleErrors: 0 } });
  assert.equal(failed.isError, true);
  const passed = await client.callTool({ name, arguments: { lcpMs: 20, requests: 1, consoleErrors: 0 } });
  assert.deepEqual(passed.structuredContent, { passed: true, findings: [] });
}

test('real MCP stdio exchanges frames and survives expected tool errors', async t => {
  const client = new Client(metadata);
  t.after(() => client.close());
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.js', '--stdio'] }));
  await exercise(client);
});

test('Streamable HTTP accepts a local client and rejects a foreign origin', async t => {
  const server = makeHttpServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = new URL('http://127.0.0.1:' + server.address().port + '/mcp');
  assert.equal((await fetch(url, { headers: { Origin: 'https://other.example' } })).status, 403);
  const client = new Client(metadata);
  t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(url));
  await exercise(client);
});

test('a rejected edit leaves the fixture intact and an approved edit adds one label', async t => {
  const fixture = await startFixture();
  t.after(() => fixture.close());
  const original = await readFile(fixture.file, 'utf8');
  assert.equal((await applyPatch(fixture.file, async () => false)).applied, false);
  assert.equal(await readFile(fixture.file, 'utf8'), original);
  assert.deepEqual(await applyPatch(fixture.file, async () => true), { applied: true });
  const patched = await fetch(fixture.url).then(response => response.text());
  assert.equal(patched.match(/<label for="course-query">/g).length, 1);
  assert.equal((await applyPatch(fixture.file, async () => true)).applied, false);
});
