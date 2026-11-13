import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createChairYogaMediaHandler, buildChairYogaAllowlist } from '../tools/chair-yoga-media-server.mjs';

test('local media server requires bearer auth, limits paths and serves byte ranges', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chair-yoga-media-'));
  const file = path.join(root, 'video.mp4');
  fs.writeFileSync(file, Buffer.from('abcdef'));
  const token = 't'.repeat(64);
  const server = createServer(createChairYogaMediaHandler({ root, token, allowlist: new Map([['/videos/video.mp4', 'video.mp4']]) }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/videos/video.mp4`)).status, 401);
    const denied = await fetch(`${base}/videos/video.mp4`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(denied.status, 200);
    assert.equal(await denied.text(), 'abcdef');
    const partial = await fetch(`${base}/videos/video.mp4`, { headers: { Authorization: `Bearer ${token}`, Range: 'bytes=1-3' } });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), 'bytes 1-3/6');
    assert.equal(await partial.text(), 'bcd');
    assert.equal((await fetch(`${base}/videos/../video.mp4`, { headers: { Authorization: `Bearer ${token}` } })).status, 404);
    assert.equal((await fetch(`${base}/not-allowlisted`, { headers: { Authorization: `Bearer ${token}` } })).status, 404);
    assert.equal((await fetch(`${base}/videos/video.mp4`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 405);
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('server allowlist is built only from approved Chair Yoga catalog and narration paths', () => {
  const paths = buildChairYogaAllowlist();
  assert.equal([...paths.keys()].filter(key => key.startsWith('/videos/')).length, 36);
  assert.equal([...paths.keys()].filter(key => key.startsWith('/images/')).length, 36);
  assert.ok([...paths.keys()].some(key => key.startsWith('/narration/production/')));
  assert.ok([...paths.keys()].some(key => key.startsWith('/narration/review-2026-11-12-miriam/')));
  assert.ok(!paths.has('/videos/../../package.json'));
});
