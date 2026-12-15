import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {formatBuildDate} from '../buildInfoDate.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');

test('build information date formatting accepts timezone name with explicit date fields',()=>{
  const formatted=formatBuildDate('2026-12-04T21:27:00.000Z','en-US');
  assert.match(formatted,/2026/);
  assert.ok(formatted.length>10);
});

test('invalid or absent build timestamps render a safe fallback',()=>{
  assert.equal(formatBuildDate(undefined),'Unavailable in this build');
  assert.equal(formatBuildDate('not-a-date'),'Unavailable in this build');
});

test('a broken platform date formatter still displays the installed build timestamp in UTC',t=>{
  t.mock.method(Intl,'DateTimeFormat',()=>{throw new TypeError('Date formatting is unavailable');});
  assert.equal(formatBuildDate('2026-12-04T21:27:00.000Z'),'2026-12-04 21:27 UTC');
});

test('platform build information does not combine date styles with timezoneName',()=>{
  const source=readFileSync(resolve(root,'PlatformBuildInfo.tsx'),'utf8');
  assert.match(source,/formatBuildDate\(build\?\.buildDate\)/);
  assert.doesNotMatch(source,/dateStyle\s*:|timeStyle\s*:/);
});
