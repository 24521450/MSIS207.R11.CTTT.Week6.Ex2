import { once } from 'node:events';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const original = '<input id="course-query" type="search">';
const labeled = '<label for="course-query">Search courses</label>\n  ' + original;

export async function startFixture() {
  const html = await readFile(new URL('../fixture/index.html', import.meta.url), 'utf8');
  const dir = await mkdtemp(join(tmpdir(), 'w6-course-qa-'));
  const file = join(dir, 'index.html');
  await writeFile(file, html);
  const server = createServer(async (req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    try {
      const body = await readFile(file, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(body),
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      }).end(body);
    } catch {
      res.writeHead(500).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Expected a TCP fixture');
  return {
    url: 'http://127.0.0.1:' + addr.port + '/',
    file,
    async close() {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await rm(dir, { recursive: true });
    },
  };
}

export async function requestApproval() {
  if (!process.stdin.isTTY) return false;
  const terminal = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await terminal.question(
      'Add the label "Search courses" to the temporary course-query input? Type yes to apply. ',
    )).trim().toLowerCase() === 'yes';
  } finally {
    terminal.close();
  }
}

export async function applyPatch(file: string, approve: () => Promise<boolean>) {
  if (!await approve()) return { applied: false, reason: 'User approval required.' };
  const html = await readFile(file, 'utf8');
  if (html.includes(labeled)) return { applied: false, reason: 'The label already exists.' };
  if (html.split(original).length !== 2) throw new Error('Fixture differs from the expected template.');
  await writeFile(file, html.replace(original, labeled));
  return { applied: true };
}
