import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { FAIRWAYMAPPER_COURSE_GEOMETRY_PATH, createFairwayMapperCourseGeometryHandler } from './fairwaymapper-course-geometry.mjs';

const now = 1_800_000_000_000;
const lookup = { courseId: 'stracka:MONROE-NY-SYNTHETIC', osmRef: { type: 'way', id: 9001 } };
const directory = { schema: 'soulgolf.osm-course-directory.v1', license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors · via FairwayMapper', sourceURL: 'https://api.fairwaymapper.com/api/interpreter',
  sourceResponseSHA256: 'a'.repeat(64), fetchedAt: '2026-12-01T00:00:00Z', osmTimestamp: '2026-12-01T00:00:00Z',
  courses: [{ osmType: 'way', osmId: 9001, name: 'Monroe Country Club', latitude: 41.315, longitude: -74.182, city: 'Monroe', state: 'NY' }] };
const upstream = () => new Response(JSON.stringify({ osm3s: { timestamp_osm_base: '2026-12-01T00:00:00Z' }, elements: [
  { type: 'way', id: 9001, tags: { leisure: 'golf_course', name: 'Monroe Country Club' }, geometry: [{ lon: -74.18, lat: 41.31 }, { lon: -74.18, lat: 41.32 }, { lon: -74.19, lat: 41.32 }, { lon: -74.18, lat: 41.31 }] },
  { type: 'way', id: 9002, tags: { golf: 'hole', ref: '1' }, geometry: [{ lon: -74.18, lat: 41.31 }, { lon: -74.181, lat: 41.311 }] },
] }), { status: 200, headers: { 'content-type': 'application/json' } });
function request() {
  const req = Readable.from([JSON.stringify(lookup)]);
  req.method = 'POST'; req.url = FAIRWAYMAPPER_COURSE_GEOMETRY_PATH;
  req.headers = { authorization: 'Bearer synthetic.jwt' }; req.socket = { encrypted: true };
  return req;
}
function response() {
  return { statusCode: 0, headers: {}, body: '', writeHead(status, headers) { this.statusCode = status; this.headers = headers; },
    end(body) { this.body = body; this.writableEnded = true; } };
}
function handler({ cacheStore, fetcher }) {
  return createFairwayMapperCourseGeometryHandler({ apiKey: 'fm_SYNTHETIC_KEY_12345', directory, cacheStore,
    fetcher, now: () => now, verifyMember: async token => token === 'synthetic.jwt' ?
      { id: '11111111-1111-4111-8111-111111111111', expiresAt: now + 60_000 } : null });
}

test('geometry response is successful only after durable cache population and later handler reads cache', async () => {
  const records = new Map(); let fetchCount = 0, writeCount = 0;
  const cacheStore = { read: async ref => records.get(`${ref.type}:${ref.id}`) ?? null,
    write: async (ref, value) => { writeCount++; records.set(`${ref.type}:${ref.id}`, value); }, list: async () => [...records.values()] };
  const fetcher = async () => { fetchCount++; return upstream(); };
  const first = response(); await handler({ cacheStore, fetcher })(request(), first);
  assert.equal(first.statusCode, 200); assert.equal(writeCount, 1); assert.equal(fetchCount, 1);
  const second = response(); await handler({ cacheStore, fetcher })(request(), second);
  assert.equal(second.statusCode, 200); assert.equal(writeCount, 1); assert.equal(fetchCount, 1);
  assert.equal(JSON.parse(second.body).courseName, 'Monroe Country Club');
});

test('geometry cache write failure is explicit and never reported as successful cached delivery', async () => {
  let fetchCount = 0;
  const cacheStore = { read: async () => null, write: async () => { throw Error('disk denied'); }, list: async () => [] };
  const res = response(); await handler({ cacheStore, fetcher: async () => { fetchCount++; return upstream(); } })(request(), res);
  assert.equal(fetchCount, 1); assert.equal(res.statusCode, 503);
  assert.equal(JSON.parse(res.body).error, 'GEOMETRY_CACHE_WRITE_FAILED');
});
