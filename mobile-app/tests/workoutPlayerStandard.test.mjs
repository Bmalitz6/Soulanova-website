import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>readFileSync(resolve(root,file),'utf8');
const app=read('App.tsx');
const programs=[
  {name:'Tai Chi',file:'TaiChiMemberExperience.tsx',narration:'bindEvents'},
  {name:'Chair Yoga',file:'ChairYogaScreen.tsx',narration:'NarrationTrack'},
  {name:'Stretching',file:'SoulStretchScreen.tsx',narration:'getApprovedStretchNarrationSource'},
  {name:'SoulStrength',file:'GuidedStrengthWorkout.tsx',narration:'processNarrationTimeline'},
];

test('all guided workout programs share AirPlay and Screen Mirroring controls',()=>{
  for(const program of programs){
    const source=read(program.file);
    assert.match(source,/VideoOutputControls player=\{(?:player|video)\}/,program.name+' shares output controls');
    assert.ok(source.includes(program.narration),program.name+' retains synchronized narration path');
    assert.match(source,/allowsExternalPlayback=true|allowsExternalPlayback = true|p\.allowsExternalPlayback=true/,program.name+' permits external video output');
    assert.match(source,/allowsExternalPlayback\s*:\s*false/,program.name+' keeps narration controlled by synchronized local playback while the audio session routes externally');
    assert.ok(app.split('\n').some(line=>line.includes('<ProgramBuildInfoLayer ')&&
      line.includes(`programName="${program.name}"`)),program.name+' has shared build information');
  }
});

test('all guided workout players expose progress and explicit playback controls',()=>{
  for(const program of programs){
    const source=read(program.file);
    assert.match(source,/<PlaybackProgress\b|progressbar|progressTrack/,program.name+' exposes workout progress');
    assert.match(source,/Pause|pause|togglePause|pauseIntent/,program.name+' exposes pause/resume');
  }
  const sharedOutput=read('VideoOutputControls.tsx');
  assert.match(sharedOutput,/VideoAirPlayButton/);
  assert.match(sharedOutput,/Screen Mirroring/);
});

test('Tai Chi keeps the iOS AirPlay session active and V2 delivers narration through the video player',()=>{
  const source=read('TaiChiMemberExperience.tsx');
  assert.match(source,/if\(Platform\.OS==='ios'\)\{[\s\S]*?p\.allowsExternalPlayback=true;[\s\S]*?p\.audioMixingMode='doNotMix';/);
  assert.match(source,/useAudioPlayer\(null,\{[^}]*keepAudioSessionActive:!singleTrack&&Platform\.OS==='ios'[^}]*allowsExternalPlayback:false/);
  assert.match(source,/p\.muted=!singleTrack/);
  assert.match(source,/if\(singleTrack\)\{video\.volume=volume;video\.muted=muted;/);
  assert.match(source,/p\.loop=false/);
});
