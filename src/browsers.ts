import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
function connect(name: string, script: string, args: string[]) {
  const transport = new StdioClientTransport({
    command: process.execPath, args: [script, ...args], stderr: 'inherit',
  });
  const client = new Client({ name, version: '1.0.0' });
  return client.connect(transport).then(() => client, async error => {
    await transport.close();
    throw error;
  });
}

export async function openBrowsers(url: string) {
  const options = ['--headless', '--isolated'];
  const playwright = await connect('course-a11y', join(dirname(require.resolve('@playwright/mcp')), 'cli.js'),
    [...options, '--browser', 'chrome', '--allowed-origins', new URL(url).origin]);
  const devtools = await connect('course-perf', join(dirname(require.resolve('chrome-devtools-mcp')),
    'bin/chrome-devtools-mcp.js'), [...options, '--no-usage-statistics', '--no-performance-crux']).catch(async error => {
    await playwright.close();
    throw error;
  });
  async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args });
    const content = result.content.flatMap(item => item.type === 'text' ? [item.text] : []).join('\n');
    if (result.isError) throw new Error(content.slice(0, 2000));
    return content.slice(0, 12_000);
  }
  async function collectReport() {
    const pages = await call(devtools, 'list_pages');
    const id = /^([0-9]+): about:blank/m.exec(pages)?.[1];
    if (!id) throw new Error('No blank DevTools page found.');
    const pageId = Number(id);
    await call(devtools, 'navigate_page', { pageId, url });
    await call(devtools, 'performance_start_trace', { pageId, reload: true, autoStop: false });
    let performance;
    try {
      await call(devtools, 'take_snapshot', { pageId });
      // Let the page record its initial paint before the first input.
      await delay(600);
      await call(devtools, 'press_key', { pageId, key: 'Tab' });
      await call(devtools, 'press_key', { pageId, key: 'A' });
    } finally {
      performance = await call(devtools, 'performance_stop_trace', { pageId });
    }

    const network = await call(devtools, 'list_network_requests', { pageId });
    const console = await call(devtools, 'list_console_messages', { pageId });
    const request = /reqid=(\d+) GET /m.exec(network)?.[1];
    const response = request ? await call(devtools, 'get_network_request', { pageId, reqid: Number(request) }) : '';
    return { performance, network, response, console };
  }

  let report: ReturnType<typeof collectReport> | undefined;
  return {
    async snapshot() {
      await call(playwright, 'browser_navigate', { url });
      return call(playwright, 'browser_snapshot');
    },
    report() {
      return report ??= collectReport();
    },
    async close() {
      await Promise.all([playwright.close(), devtools.close()]);
    },
  };
}
