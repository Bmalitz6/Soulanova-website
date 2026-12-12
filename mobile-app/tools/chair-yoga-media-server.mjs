import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');

function readLocalEnv(file = path.join(appRoot, '.env.development.local')) {
  const values = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_[A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

function safeMediaPath(urlPath, allowlist) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return null; }
  const filename = allowlist.get(decoded);
  return filename ? filename : null;
}

export function createChairYogaMediaHandler({ root, token, allowlist }) {
  if (typeof token !== 'string' || token.length < 32) throw new Error('A local media token of at least 32 characters is required.');
  return (request, response) => {
    if (request.url === '/health' && request.method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end('ok');
      return;
    }
    const supplied = request.headers.authorization ?? '';
    const suppliedToken = supplied.startsWith('Bearer ') ? Buffer.from(supplied.slice(7)) : Buffer.alloc(0);
    const expectedToken = Buffer.from(token);
    const tokenMatches = suppliedToken.length === expectedToken.length && timingSafeEqual(suppliedToken, expectedToken);
    if (!tokenMatches) {
      response.writeHead(401, { 'Cache-Control': 'no-store' });
      response.end();
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
      response.end();
      return;
    }
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    const relative = safeMediaPath(pathname, allowlist);
    if (!relative) {
      response.writeHead(404, { 'Cache-Control': 'no-store' });
      response.end();
      return;
    }
    const absolute = path.resolve(root, relative);
    if (!absolute.startsWith(`${path.resolve(root)}${path.sep}`) || !fs.existsSync(absolute)) {
      response.writeHead(404, { 'Cache-Control': 'no-store' });
      response.end();
      return;
    }
    const stat = fs.statSync(absolute);
    if (!stat.isFile()) {
      response.writeHead(404, { 'Cache-Control': 'no-store' });
      response.end();
      return;
    }
    const extension = path.extname(absolute).toLowerCase();
    const contentType = extension === '.mp4' ? 'video/mp4' : extension === '.mp3' ? 'audio/mpeg' : 'image/jpeg';
    const range = request.headers.range;
    let start = 0;
    let end = stat.size - 1;
    let status = 200;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) {
        response.writeHead(416, { 'Content-Range': `bytes */${stat.size}`, 'Cache-Control': 'no-store' });
        response.end();
        return;
      }
      if (!match[1]) {
        const suffix = Number(match[2]);
        start = Math.max(0, stat.size - suffix);
      } else start = Number(match[1]);
      if (match[2] && match[1]) end = Math.min(stat.size - 1, Number(match[2]));
      if (start >= stat.size || end < start) {
        response.writeHead(416, { 'Content-Range': `bytes */${stat.size}`, 'Cache-Control': 'no-store' });
        response.end();
        return;
      }
      status = 206;
    }
    const headers = {
      'Content-Type': contentType,
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    response.writeHead(status, headers);
    if (request.method === 'HEAD') response.end();
    else fs.createReadStream(absolute, { start, end }).pipe(response);
  };
}

export function buildChairYogaAllowlist(appRootPath = appRoot) {
  const catalog = JSON.parse(fs.readFileSync(path.join(appRootPath, 'assets/chair-yoga/source/catalog.json'), 'utf8'));
  const narration = JSON.parse(fs.readFileSync(path.join(appRootPath, 'assets/chair-yoga/source/narration-drafts.json'), 'utf8'));
  const allowlist = new Map();
  for (const movement of catalog.movements ?? []) {
    for (const [source, websitePrefix, localPrefix] of [
      [movement.videoUrl, '/app/videos/chair-yoga/', 'videos/'],
      [movement.thumbnailUrl, '/app/images/chair-yoga/', 'images/'],
    ]) {
      if (typeof source === 'string' && source.startsWith(websitePrefix)) {
        const basename = path.posix.basename(source);
        if (basename === source.slice(websitePrefix.length)) allowlist.set(`/${localPrefix}${basename}`, `${localPrefix}${basename}`);
      }
    }
  }
  for (const draft of narration.drafts ?? []) {
    for (const track of Object.values(draft.loopScripts ?? {})) {
      if (typeof track?.audioUrl !== 'string' || !track.audioUrl.startsWith('/app/chair-yoga/narration/')) continue;
      const relative = track.audioUrl.slice('/app/chair-yoga/narration/'.length);
      const normalized = path.posix.normalize(relative);
      if (!normalized.startsWith('../') && !path.posix.isAbsolute(normalized)) allowlist.set(`/narration/${normalized}`, `source/narration/${normalized}`);
    }
  }
  return allowlist;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = readLocalEnv();
  const token = env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MEDIA_TOKEN;
  const port = Number(env.EXPO_PUBLIC_SOULANOVA_CHAIR_YOGA_MEDIA_PORT ?? 8093);
  if (!token || token.length < 32 || !Number.isInteger(port) || port < 1024 || port > 65535) {
    process.stderr.write('Chair Yoga local media server is not configured. Set the ignored Development media token and port.\n');
    process.exitCode = 1;
  } else {
    const server = createServer(createChairYogaMediaHandler({ root: path.join(appRoot, 'assets/chair-yoga'), token, allowlist: buildChairYogaAllowlist() }));
    server.listen(port, '0.0.0.0', () => process.stdout.write(`Chair Yoga local media server listening on port ${port}; media paths and credentials are not logged.\n`));
  }
}
