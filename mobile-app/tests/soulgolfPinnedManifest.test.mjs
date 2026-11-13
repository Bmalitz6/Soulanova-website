import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=path.resolve('..');
const digest=file=>createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
test('published host manifest pins package/test blobs, canonical source and exact lockfile dependencies',()=>{const m=JSON.parse(fs.readFileSync(path.join(root,'docs/mobile-integration/SOULGOLF_MOUNT_MANIFEST_2026-11-13.json'),'utf8'));assert.equal(m.status,'PRIVATELY_MOUNTED_DEFAULT_OFF');assert.equal(m.canonicalSourceCommit,'b48d73e60bfb1ab35c02952176c64de209ca59a7');assert.equal(m.programOrderCommit,'d14f07d99005a02ac32ae7c2ef30c61e8e507e70');for(const item of [...m.packageFiles,...m.testArtifacts])assert.equal(digest(item.path),item.sha256,item.path);assert.equal(digest('mobile-app/package-lock.json'),m.dependencyPins.lockfileSha256);assert.equal(digest('mobile-app/package.json'),m.dependencyPins.packageJsonSha256);const lock=JSON.parse(fs.readFileSync(path.join(root,'mobile-app/package-lock.json'),'utf8'));for(const [name,version] of Object.entries(m.dependencyPins.exactVersions))assert.equal(lock.packages['node_modules/'+name].version,version,name);assert.ok(m.requiredHostInterfaces.length>=10);});
