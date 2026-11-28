import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');

test('native V3 snapshot preserves typed cache selection while sending canonical string IDs',()=>{
  const source=fs.readFileSync(path.join(root,'native/SoulGolfDirectCacheWatchV3.swift'),'utf8');
  const completeCourse=fs.readFileSync(path.join(root,'soulgolf/completeCourse/session.ts'),'utf8');
  assert.match(source,/canonicalText\(fromJSON: selectedCourse\) == courseId/);
  assert.match(source,/uniqueSelectionIndex\(/,'V3 tee membership uses canonical source-ID comparison');
  assert.match(source,/courseValues: teeCards\.map \{ \$0\["courseId"\] \}/);
  assert.match(source,/teeValues: teeCards\.map \{ \$0\["teeId"\] \}/);
  assert.match(source,/canonicalText\(card\["teeId"\]\) == teeId/);
  assert.match(completeCourse,/type CardHole=\{sourceIndex:number;id:number;/,'verified course normalization emits numeric source hole IDs');
  assert.match(source,/canonicalSourceID\(row\["holeId"\]\)/,'V3 canonicalizes the numeric cached hole ID at the wire boundary');
  assert.match(source,/normalizedSHA256: read\.record\.normalizedSHA256/,'source hash remains bound to the original typed cache');
  assert.doesNotMatch(source,/sourceTextID\(row\["holeId"\]\)/);
  assert.doesNotMatch(source,/selectedCourse == \(try encodedID\(courseId\)\)/);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'soulanova-source-id-'));
  const binary=path.join(directory,'source-id-tests');
  try{
    execFileSync('/usr/bin/swiftc',[path.join(root,'native/SoulGolfSourceID.swift'),path.join(root,'tests/native-source-id/main.swift'),'-o',binary],{cwd:root,stdio:'pipe'});
    assert.match(execFileSync(binary,[],{cwd:root,encoding:'utf8'}),/PASS: 18 source-ID and V3 selection cases/);
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
