import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { programVisualSource } from './support/programVisualSource.mjs';

const project = 'https://dscbavbnlubfmfhudqwy.supabase.co';
const memberId = 'test-member';
const tee = { latitude: 37.45, longitude: -120.18 };
const green = { latitude: 37.45, longitude: -120.176 };
const shapes = [{ kind: 'Green', points: [
  green, { ...green, latitude: 37.4501 }, { ...green, longitude: -120.1761 },
] }];
const walk = tree => Array.isArray(tree) ? tree.flatMap(walk)
  : tree && typeof tree === 'object' ? [tree, ...walk(tree.props?.children)] : [];
const copy = nodes => nodes.filter(node => node.type === 'Text')
  .map(node => node.props.children.join('')).join(' ');

function fixture(course, providers, id, { mapInitiallyUnavailable = false, searchTemporarilyUnavailable = false, partialBatch = false, rejectScoreWrite = false, teePositionAvailable = true, providerTeeYards = 380, searchByName, v2 = false, savedTee, cardHoles=9, primaryLayout, unmappedHoles=[] } = {}) {
  const calls = [];
  let ready = !mapInitiallyUnavailable;
  let rounds = [], keyboardDismissals = 0;
  let shots = {schemaVersion:1,memberScope:memberId,revision:0,pending:[],records:[]};
  const storage = {
    async readPhoneFieldRounds({memberScope}) {
      return {schemaVersion:'soulanova.phone-field-rounds.v1',memberScope,rounds};
    },
    async writePhoneFieldRounds({memberScope,rounds:next}) {
      if(rejectScoreWrite&&next.some(round=>round.holes.some(hole=>hole.strokes!==null)))return {saved:false};
      rounds=structuredClone(next);
      return {saved:true,memberScope,roundCount:rounds.length};
    },
    async readGolfShotHistory({memberScope}) {
      assert.equal(memberScope,memberId);
      return structuredClone(shots);
    },
    async writeGolfShotHistory({memberScope,expectedRevision,log}) {
      assert.equal(memberScope,memberId);
      assert.equal(expectedRevision,shots.revision);
      shots=structuredClone({...log,revision:shots.revision+1});
      return structuredClone(shots);
    },
  };
  const mapFor = hole => unmappedHoles.includes(hole)?null:({ courseId: 'golfbert-preview-' + id, hole, tee, green, surfaces: shapes });
  const scorecard = {
    id: 'fixture-card', provider: 'GolfCourseAPI',
    tees: [{
      group: 'male', name: 'White',
      holes: Array.from({length:cardHoles},(_,index)=>index+1).map(number => ({ number, par: 4, yards: 380, handicap: number })),
    }],
  };
  const supabase = {
    auth: { getSession: async () => ({ data: { session: { user: { id: memberId } } } }) },
    functions: { async invoke(endpoint, request) {
      calls.push({ endpoint, body: request.body, timeout: request.timeout });
      const { body } = request;
      if (endpoint === 'soulgolf-scorecard') return { data: { scorecard } };
      if (body.action === 'search') return !ready&&searchTemporarilyUnavailable
        ? {error:{context:{status:503}}} : {data:{courses:ready?(searchByName?.(body.name)??providers):[]}};
      assert.equal(body.courseId, id, 'must request the selected provider layout, including when siblings exist');
      if (body.action === 'tees') return {data:{courseId:'golfbert-preview-'+id,cards:[{
        courseId:'golfbert-preview-'+id,courseName:course.name,teeName:'White',
        holes:scorecard.tees[0].holes.map(h=>({...h,yards:providerTeeYards})),
      }]}};
      if (body.action === 'hole-map') return mapFor(body.hole)?{data:mapFor(body.hole)}:{error:{context:{status:404}}};
      if (body.teeName!==undefined) {
        assert.equal(body.teeName,'White');
        if(teePositionAvailable)return {data:{...mapFor(body.hole),teeName:'White'}};
        return {error:{context:{status:502}}};
      }
      assert.equal(body.action, 'mapped-hole-previews', 'primary scorecard must suppress extra tee-card acquisition');
      const holes = partialBatch ? body.holes.slice(0, 1) : body.holes;
      return { data: {
        courseId: 'golfbert-preview-' + id, previews: holes.map(number => ({ number, map: mapFor(number) })),
      } };
    } },
  };
  const visual = programVisualSource(390, 844, undefined, {
    effects: true, timers: { setInterval: () => 0, setTimeout: () => 0 },
    env: { EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED: 'true', EXPO_PUBLIC_SUPABASE_URL: project, ...(v2?{EXPO_PUBLIC_SOULANOVA_CHANNEL:'v2-external-testflight'}:{}) },
    supabaseBoundary: { supabase, supabaseProjectUrl: project },
    nativeOverrides: {NativeModules:{SoulWalkWatchConnectivityModule:storage},Keyboard:{dismiss(){keyboardDismissals++;}}},
  });
  const { CourseExperience } = visual.load('soulgolf/satellite/CourseExperience.tsx');
  if(savedTee){
    const {newLocalCourseRound}=visual.load('soulgolf/fieldRound.ts');
    const saved=newLocalCourseRound(memberId,{courseId:course.key,courseName:course.name,teeName:savedTee,
      holes:scorecard.tees[0].holes},9,3);
    rounds=[{...saved,isActive:true}];
  }
  const props = {
    course, map: null,
    onBack() {}, targetMemberScope: memberId,
    currentMember: () => memberId, memberSessionCurrent: () => true,
    ...(primaryLayout?{nationalCourse:{layout:primaryLayout,pack:null,pending:false}}:{}),
  };
  async function settle() {
    let nodes;
    for (let tick = 0; tick < 12; tick++) {
      nodes = walk(visual.expand({ type: CourseExperience, props }));
      visual.flushEffects();
      await new Promise(resolve => setImmediate(resolve));
    }
    return nodes;
  }
  return { calls, settle, enableMaps() { ready = true; }, readRounds:()=>rounds, readShots:()=>shots, keyboardDismissals:()=>keyboardDismissals };
}

test('every verified scorecard can resolve hole imagery independently of tee-card fallback', async () => {
  const examples = [
    {
      course: { key: 'ridge', name: 'Redwood Ridge Golf Club', city: 'Oakridge', state: 'OR', zip: '97463' },
      providers: [{ id: 87034, label: 'Redwood Ridge Golf Club', city: 'Oakridge', state: 'OR', zip: '97463' }],
      id: 87034,
    },
    {
      course: { key: 'harbor', name: 'Harbor View At Bay Club', city: 'Rockport', state: 'ME', zip: '04856' },
      providers: [
        { id: 96128, label: 'Bay Club (Tidal course)', city: 'Rockport', state: 'ME', zip: '04856' },
        { id: 39478, label: 'Bay Club (Harbor View course)', city: 'Rockport', state: 'ME', zip: '04856' },
      ],
      id: 39478,
    },
  ];
  for (const { course, providers, id } of examples) {
    const { calls, settle } = fixture(course, providers, id, { partialBatch: true });
    const list = await settle();
    assert.ok(list.some(node => node.props?.accessibilityLabel === 'Hole 1 map thumbnail · Golfbert'));
    assert.ok(list.some(node => node.props?.accessibilityLabel === 'Hole 2 map thumbnail · Golfbert'));
    assert.ok(list.some(node => node.props?.accessibilityLabel === 'Choose a tee box'));
    assert.equal(calls.filter(({ body }) => body.action === 'search').length, 1);
    assert.ok(calls.every(({ timeout }) => Number.isFinite(timeout) && timeout > 0));
    list.find(node => node.props?.testID === 'hole-row-1').props.onPress();
    const detail = await settle();
    assert.ok(detail.some(node => node.props?.testID === 'golfbert-hole-diagram'));
    assert.match(copy(detail), /380 yd/);
    assert.doesNotMatch(copy(detail), /Loading hole imagery|Hole imagery is unavailable/);
    assert.ok(!calls.some(({ body }) => body.action === 'hole-map'), 'detail reuses the thumbnail preview');
  }
});

test('a Golfbert directory favorite opens every numbered preview using its saved provider identity', async () => {
  for (const [id, name, city, state] of [
    [87034, 'Redwood Ridge Golf Club', 'Oakridge', 'OR'],
    [39478, 'Harbor View At Bay Club', 'Rockport', 'ME'],
  ]) {
    const course = { key:'course:golfbert-preview-'+id, name, city, state, source:'course-api' };
    const {calls, settle} = fixture(course, [], id, {mapInitiallyUnavailable:true, searchTemporarilyUnavailable:true});
    const list = await settle();
    list.find(node => node.props?.testID === 'hole-row-1').props.onPress();
    for (let hole = 1; hole <= 9; hole++) {
      const detail = await settle();
      assert.match(copy(detail),new RegExp('Hole\\s+'+hole+'(?:\\D|$)'));
      assert.ok(detail.some(node => node.props?.testID === 'golfbert-hole-diagram'));
      assert.ok(calls.some(({body}) => body.hole === hole || body.holes?.includes(hole)));
      if (hole < 9) detail.find(node => node.props?.accessibilityLabel === 'Next hole').props.onPress();
    }
    assert.ok(!calls.some(({body}) => body.action === 'search'));
  }
});

test('a named municipal layout resolves its quoted provider alias without selecting a sibling or another locality',async()=>{
  const course={key:'harbor-south',name:'South At Harbor Ridge Municipal Golf Course',city:'Bend',state:'OR',zip:'97701'};
  const id=86917;
  const providers=[
    {id:86915,label:"Harbor Ridge Golf Club ' North Course '",city:'Bend',state:'OR',zip:'97701'},
    {id,label:"Harbor Ridge Golf Club ' South Course '",city:'Bend',state:'OR',zip:'97701'},
    {id:86920,label:"Harbor Ridge Golf Club ' South Course '",city:'Redmond',state:'OR',zip:'97756'},
  ];
  const check=fixture(course,providers,id,{searchByName:name=>name==='Harbor Ridge'?providers:[]});
  const list=await check.settle();
  list.find(node=>node.props?.testID==='hole-row-1').props.onPress();
  const detail=await check.settle();
  assert.ok(detail.some(node=>node.props?.testID==='golfbert-hole-diagram'));
  const searches=check.calls.filter(({body})=>body.action==='search').map(({body})=>body.name);
  assert.deepEqual(searches,['Harbor Ridge Municipal Golf Course','Harbor Ridge']);
  const mapCalls=check.calls.filter(({body})=>body.courseId);
  assert.ok(mapCalls.length);
  assert.ok(mapCalls.every(({body})=>body.courseId===id));
});

test('a coverage gap shows a scorecard and scoring without a retry',async()=>{
  const course={key:'mesa',name:'Silver Mesa Golf Club',city:'Mesa',state:'AZ',zip:'85201'};
  const check=fixture(course,[],75862,{mapInitiallyUnavailable:true});
  const list=await check.settle();
  list.find(node=>node.props?.testID==='hole-row-1').props.onPress();
  const detail=await check.settle();
  assert.match(copy(detail),/Scorecard view/);
  assert.match(copy(detail),/380 yd from tee/);
  assert.doesNotMatch(copy(detail),/Retry map|Checking map availability/);
  assert.ok(detail.some(node=>node.props?.accessibilityLabel==='Next hole'));
  const enter=detail.find(node=>node.props?.accessibilityLabel==='Score Hole 1');
  assert.match(copy(walk(enter)),/Enter score/);
  enter.props.onPress();
  const scoring=await check.settle();
  assert.ok(scoring.some(node=>node.props?.accessibilityLabel==='Strokes'));
});

test('the common fallback checks every missing hole and preserves other holes when coverage is partial',async()=>{
  const course={key:'coastal',name:'Coastal Ridge Golf Club',city:'Newport',state:'OR',zip:'97365'},id=76818;
  const primaryLayout={kind:'opengolf-osm',directoryKey:course.key,sourceHash:'verified',sourceURL:'https://www.openstreetmap.org/copyright',
    attribution:'OpenStreetMap contributors',holeNumbers:[1],paths:new Map([[1,[tee,green]]]),context:new Map()};
  const check=fixture(course,[{...course,id,label:course.name}],id,{cardHoles:18,primaryLayout,unmappedHoles:[6]});
  let nodes=await check.settle();
  nodes.find(node=>node.props?.testID==='hole-row-1').props.onPress();
  for(let hole=1;hole<=18;hole++){
    nodes=await check.settle();
    assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Score Hole '+hole));
    if(hole===1)assert.ok(!check.calls.some(({body})=>body.hole===1||body.holes?.includes(1)),'existing national map takes priority');
    else{
      assert.ok(check.calls.some(({body})=>body.hole===hole||body.holes?.includes(hole)),`missing hole ${hole} uses Golfbert`);
      if(hole===6)assert.match(copy(nodes),/Scorecard view/);
      else assert.ok(nodes.some(node=>node.props?.testID==='golfbert-hole-diagram'),`mapped hole ${hole} is available`);
    }
    if(hole<18)nodes.find(node=>node.props?.accessibilityLabel==='Next hole').props.onPress();
  }
});

test('a temporary map lookup failure keeps scoring and retries the exact course', async () => {
  const course = { key: 'mesa', name: 'Silver Mesa Golf Club', city: 'Mesa', state: 'AZ', zip: '85201' };
  const providers = [{ id: 75862, label: course.name, city: course.city, state: course.state, zip: course.zip }];
  const check = fixture(course, providers, 75862, {mapInitiallyUnavailable:true,searchTemporarilyUnavailable:true});
  const list = await check.settle();
  list.find(node => node.props?.testID === 'hole-row-1').props.onPress();
  const detail = await check.settle();
  assert.match(copy(detail), /Scorecard view.*Map temporarily unavailable/);
  assert.doesNotMatch(copy(detail), /Checking map availability/);
  assert.match(copy(detail), /380 yd from tee/);
  check.enableMaps();
  detail.find(node => node.type === 'Pressable' && copy(walk(node)) === 'Retry map').props.onPress();
  const refreshed = await check.settle();
  assert.ok(refreshed.some(node => node.props?.testID === 'golfbert-hole-diagram'));
  assert.ok(check.calls.some(({ body }) => body.action === 'hole-map'));
});

test('saving a hole from the map returns to the next map after score readback', async () => {
  const course = {key:'pine',name:'Pine Ridge Golf Club',city:'Bend',state:'OR',zip:'97701'};
  const id = 76423;
  for(const rejectScoreWrite of [false,true]){
    const check = fixture(course,[{...course,label:course.name,id}],id,{rejectScoreWrite});
    let nodes = await check.settle();
    nodes.find(node=>node.props?.testID==='hole-row-1').props.onPress();
    nodes = await check.settle();
    nodes.find(node=>node.props?.accessibilityLabel==='Score Hole 1').props.onPress();
    nodes = await check.settle();
    nodes.find(node=>node.type==='TextInput'&&node.props.accessibilityLabel==='Strokes').props.onChangeText('4');
    nodes = await check.settle();
    nodes.find(node=>node.type==='TextInput'&&node.props.accessibilityLabel==='Putts').props.onChangeText('2');
    nodes = await check.settle();
    nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Save & Next Hole').props.onPress();
    nodes = await check.settle();
    const [round]=check.readRounds();
    if(rejectScoreWrite){
      assert.equal(round.currentHole,1);
      assert.equal(round.holes[0].strokes,null);
      assert.match(copy(nodes),/hole did not advance/i);
      assert.ok(nodes.some(node=>node.type==='TextInput'&&node.props.accessibilityLabel==='Strokes'));
      assert.equal(check.keyboardDismissals(),0);
    }else{
      assert.equal(round.currentHole,2);
      assert.equal(round.holes[0].strokes,4);
      assert.equal(round.holes[0].putts,2);
      assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Score Hole 2'));
      assert.ok(nodes.some(node=>node.props?.testID==='golfbert-hole-diagram'));
      assert.ok(!nodes.some(node=>node.type==='TextInput'&&node.props.accessibilityLabel==='Strokes'));
      assert.equal(check.keyboardDismissals(),1);
    }
  }
});

test('V2 map scoring saves by tap, opens a scorecard and resumes the next hole only after Play',async()=>{
 const course={key:'pine',name:'Pine Ridge Golf Club',city:'Bend',state:'OR',zip:'97701'},id=76423;
 for(const rejectScoreWrite of [false,true]){
  const check=fixture(course,[{...course,label:course.name,id}],id,{v2:true,rejectScoreWrite});
  let nodes=await check.settle();nodes.find(node=>node.props?.testID==='hole-row-1').props.onPress();
  nodes=await check.settle();nodes.find(node=>node.props?.accessibilityLabel==='Score Hole 1').props.onPress();
  nodes=await check.settle();
  assert.match(copy(nodes),/Strokes.*Putts.*Fairway/);
  nodes.find(node=>node.props?.accessibilityLabel==='4 strokes, Par').props.onPress();
  nodes=await check.settle();nodes.find(node=>node.props?.accessibilityLabel==='2 putts').props.onPress();
  nodes=await check.settle();nodes.find(node=>node.props?.accessibilityLabel==='Fairway Hit').props.onPress();
  nodes=await check.settle();nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Save score').props.onPress();
  nodes=await check.settle();const [round]=check.readRounds();
  if(rejectScoreWrite){assert.equal(round.currentHole,1);assert.equal(round.holes[0].strokes,null);assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='4 strokes, Par'));assert.equal(check.keyboardDismissals(),0);continue;}
  assert.equal(round.currentHole,2);assert.equal(round.holes[0].strokes,4);assert.equal(round.holes[0].putts,2);assert.equal(round.holes[0].fairway,'hit');
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Hole 1, Score 4'));
  assert.ok(nodes.some(node=>node.type==='Pressable'&&copy(walk(node))==='Play hole 2 ›'));
  nodes.find(node=>node.props?.accessibilityLabel==='Hole 1, Score 4').props.onPress();
  nodes=await check.settle();nodes.find(node=>node.props?.accessibilityLabel==='5 strokes, Bogey').props.onPress();
  nodes=await check.settle();nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Save score').props.onPress();
  nodes=await check.settle();assert.equal(check.readRounds()[0].currentHole,2,'editing a prior score preserves the current playing hole');assert.equal(check.readRounds()[0].holes[0].strokes,5);
  nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Play hole 2 ›').props.onPress();
  nodes=await check.settle();assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Score Hole 2'));assert.ok(nodes.some(node=>node.props?.testID==='golfbert-hole-diagram'));
 }
});

test('V2 hole preview can track a shot before choosing a tee or starting a round',async()=>{
  const course={key:'pine',name:'Pine Ridge Golf Club',city:'Bend',state:'OR',zip:'97701'},id=76423;
  for(const savedTee of [undefined,'Blue · male']){
    const check=fixture(course,[{...course,label:course.name,id}],id,{v2:true,savedTee});
    const savedId=check.readRounds()[0]?.id;
    let nodes=await check.settle();
    nodes.find(node=>node.props?.testID==='hole-row-1').props.onPress();
    nodes=await check.settle();
    assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Score Hole 1'));
    nodes.find(node=>node.props?.accessibilityLabel==='Track shot').props.onPress();
    nodes=await check.settle();
    assert.match(copy(nodes),/Pine Ridge Golf Club · Hole 1.*Track a shot/);
    const [round]=check.readRounds();
    assert.equal(check.readRounds().length,1);
    assert.equal(round.currentHole,1);
    assert.equal(round.teeName,savedTee??'White · male');
    if(savedId)assert.equal(round.id,savedId);
    const simulator=nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Simulator');
    assert.equal(simulator.props.disabled,false);
    simulator.props.onPress();
    nodes=await check.settle();
    nodes.find(node=>node.props?.accessibilityLabel==='Simulator distance in yards').props.onChangeText('175');
    nodes=await check.settle();
    nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Save simulator shot').props.onPress();
    nodes=await check.settle();
    assert.equal(check.readShots().records.length,1);
    assert.equal(check.readShots().records[0].roundId,round.id);
    assert.equal(check.readShots().records[0].hole,1);
  }
});

test('the shared hole map uses the selected physical tee and full imagery for a matched scorecard', async () => {
  const specificTee = {latitude:37.4524,longitude:-120.1776};
  const unverifiedAnchor = {latitude:37.45,longitude:-120.179};
  const providerId = 'golfbert-preview-84421';
  const polygons = [{key:'Green0',points:shapes[0].points,fill:'#fff'},{
    key:'Fairway1',fill:'#fff',points:[green,specificTee,{...specificTee,longitude:-120.178}],
  }];
  const sample={label:'Fixture · Hole 2',tee:unverifiedAnchor,green,polygons};
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0},
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
  });
  const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
  const props={courseId:providerId,hole:2,par:4,yards:326,teeName:'White · male',mapOnly:true,paidPreview:{data:sample}};
  const render=()=>walk(visual.expand({type:ScorecardHoleAerial,props}));
  render();
  visual.flushEffects();
  await new Promise(resolve=>setImmediate(resolve));
  let nodes=render();
  assert.ok(nodes.some(node=>node.type==='NativeGoogleMap'));
  assert.ok(!nodes.some(node=>node.type==='NativeGooglePolyline'&&node.props.coordinates.includes(unverifiedAnchor)));
  assert.match(copy(nodes),/From ball · yd/);
  assert.ok(nodes.some(node=>String(node.props?.accessibilityLabel).startsWith('Approximately ')));
  assert.ok(!nodes.some(node=>node.type==='NativeGooglePolygon'&&node.props.holes?.length));

  props.paidPreview={data:{...sample,tee:specificTee,teeName:'White'}};
  nodes=render();
  assert.ok(nodes.some(node=>node.type==='NativeGooglePolyline'&&node.props.coordinates.includes(specificTee)));
  assert.ok(!nodes.some(node=>node.type==='NativeGooglePolyline'&&node.props.coordinates.includes(unverifiedAnchor)));
  assert.ok(!nodes.some(node=>node.type==='NativeGooglePolygon'&&node.props.holes?.length));
});

test('an explicitly selected scorecard tee requests its own map and can fall back to imagery',async()=>{
  const course={key:'valley',name:'Cedar Valley Golf Club',city:'Bend',state:'OR',zip:'97701'};
  const id=98942;
  for(const teePositionAvailable of [true,false]){
    const check=fixture(course,[{...course,label:course.name,id}],id,{teePositionAvailable});
    let nodes=await check.settle();
    nodes.find(node=>node.props?.accessibilityLabel==='Choose a tee box').props.onPress();
    nodes=await check.settle();
    nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='White · Men').props.onPress();
    nodes=await check.settle();
    nodes.find(node=>node.props?.testID==='hole-row-2').props.onPress();
    nodes=await check.settle();
    assert.ok(nodes.some(node=>node.props?.testID==='golfbert-hole-diagram'));
    const detail=check.calls.filter(({body})=>body.teeName==='White'||body.action==='hole-map');
    assert.deepEqual(detail.map(({body})=>[body.hole,body.teeName??null]),teePositionAvailable?[[2,'White']]:[[2,'White'],[2,null]]);
  }
});

test('a mismatched Golfbert tee does not replace the selected scorecard or add a tee reference',async()=>{
  const course={key:'fixture',name:'Fixture Country Club',city:'Hometown',state:'NY',zip:'10900'};
  const id=1650;
  const f=fixture(course,[{id,label:course.name,city:course.city,state:course.state,zip:course.zip}],id,{providerTeeYards:340});
  let nodes=await f.settle();
  nodes.find(node=>node.props?.accessibilityLabel==='Choose a tee box').props.onPress();
  nodes=await f.settle();
  nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='White · Men').props.onPress();
  nodes=await f.settle();
  nodes.find(node=>node.props?.testID==='hole-row-4').props.onPress();
  nodes=await f.settle();
  assert.match(copy(nodes),/White · male.*380 yd from tee/);
  assert.ok(f.calls.some(call=>call.body.action==='hole-map'&&call.body.hole===4));
  assert.ok(!f.calls.some(call=>call.body.teeName&&call.body.hole===4));
});

test('starting a round reuses the same authorized tee map already shown in the preview',async()=>{
  const course={key:'valley',name:'Cedar Valley Golf Club',city:'Bend',state:'OR',zip:'97701'};
  const id=98942;
  const check=fixture(course,[{...course,label:course.name,id}],id);
  let nodes=await check.settle();
  nodes.find(node=>node.props?.accessibilityLabel==='Choose a tee box').props.onPress();
  nodes=await check.settle();
  nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='White · Men').props.onPress();
  nodes=await check.settle();
  nodes.find(node=>node.props?.testID==='hole-row-1').props.onPress();
  nodes=await check.settle();
  assert.ok(nodes.some(node=>node.props?.testID==='golfbert-hole-diagram'));
  nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Back to Course').props.onPress();
  nodes=await check.settle();
  nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Start round').props.onPress();
  nodes=await check.settle();
  assert.equal(check.readRounds()[0]?.currentHole,1);
  assert.ok(nodes.some(node=>node.props?.testID==='golfbert-hole-diagram'));
  assert.equal(check.calls.filter(({body})=>body.hole===1&&body.teeName==='White').length,1);
});

test('a verified public scorecard is usable when the licensed lookup has no card',async()=>{
  const id='11111111-1111-4111-8111-111111111111';
  const provider={id,name:'Cedar Pitch and Putt',city:'Bend',state:'OR',source:'OpenGolfAPI / © OpenStreetMap contributors',demo:false,holes:[],tees:[]};
  const course={key:'course:'+id,name:provider.name,city:provider.city,state:provider.state,course:provider};
  const holeRows=Array.from({length:9},(_,i)=>({number:i+1,par:3,yardages:{web:120+i}}));
  const teeRows=[{tee_key:'forward-female',tee_name:'Forward',gender:'Female',yardage:1116}];
  let licensedLookups=0,publicLookups=0;
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    env:{EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED:'true',EXPO_PUBLIC_SUPABASE_URL:project},
    supabaseBoundary:{supabaseProjectUrl:project,supabase:{
      auth:{getSession:async()=>({data:{session:{user:{id:memberId}}}})},
      functions:{async invoke(endpoint){licensedLookups++;assert.equal(endpoint,'soulgolf-scorecard');return {data:{scorecard:null}};}},
    }},
    fetcher:async url=>{
      publicLookups++;
      assert.ok(url.startsWith('https://api.opengolfapi.org/v1/courses/'+id+'/'));
      return Response.json(url.endsWith('/holes')?{holes:holeRows}:{tees:teeRows});
    },
  });
  const {FallbackScorecard}=visual.load('soulgolf/satellite/FallbackScorecard.tsx');
  let shownCard,started;
  const props={course,memberId,unavailable:'No scorecard',onCard:card=>{shownCard=card;},
    onPlay:card=>{started=card;},alternateScorecard:()=>null};
  async function settle(){
    let tree;
    for(let tick=0;tick<8;tick++){
      tree=walk(visual.expand({type:FallbackScorecard,props}));
      visual.flushEffects();
      await new Promise(resolve=>setImmediate(resolve));
    }
    return tree;
  }
  let nodes=await settle();
  assert.equal(licensedLookups,1);
  assert.equal(publicLookups,2);
  assert.match(copy(nodes),/© OpenStreetMap contributors/);
  assert.equal(shownCard.provider,'OpenGolfAPI');
  assert.equal(shownCard.holes.length,9);
  nodes.find(node=>node.props?.accessibilityLabel==='Choose a tee box').props.onPress();
  nodes=await settle();
  nodes.find(node=>node.type==='Pressable'&&copy(walk(node))==='Forward · Women').props.onPress();
  nodes=await settle();
  nodes.find(node=>node.type==='Pressable'&&node.props.accessibilityLabel==='Start Round').props.onPress();
  assert.equal(started.holes[8].yards,128);
  assert.equal(started.provider,'OpenGolfAPI');

  const {OpenGolfProvider}=visual.load('soulgolf/canonical/src/data/openGolf.ts');
  const invalid=new OpenGolfProvider(async url=>Response.json(
    url.endsWith('/holes')?{holes:holeRows}:{tees:[{...teeRows[0],yardage:1200}]}));
  assert.equal(await invalid.playableScorecard(provider),null,'conflicting tee and hole totals must stay unavailable');
  const mismatched=new OpenGolfProvider(async url=>Response.json(
    url.endsWith('/holes')?{holes:holeRows,course_id:'another-course'}:{tees:teeRows}));
  await assert.rejects(mismatched.playableScorecard(provider),/course identity mismatch/i);
});

test('Golfbert may use an estate suffix alias within the correct locality and never across cities',()=>{
  const {matchingGolfbertCourses}=programVisualSource().load('soulgolf/satellite/golfbertPreview.ts');
  const row={name:'Silver Oak Golf Club',city:'Bend',state:'OR',zip:'97701'};
  const candidate={id:23515,label:'Silver Oak Country Club Estates',city:'Bend',state:'OR',zip:'97701'};
  assert.deepEqual(matchingGolfbertCourses(row,[candidate]),[candidate]);
  assert.deepEqual(matchingGolfbertCourses(row,[{...candidate,city:'Portland',zip:'97201'}]),[]);
  assert.deepEqual(matchingGolfbertCourses(row,[candidate,{...candidate,id:23516}]),[]);
});

test('Browse retries a short course name with the same search filters when the full name has no matches',async()=>{
  const {OpenGolfProvider}=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval}}).load('soulgolf/canonical/src/data/openGolf.ts');
  const requests=[];
  const courses=[
    {id:'11111111-1111-4111-8111-111111111111',course_name:'East West At Arroyo Loma Golf Country Club',city:'Example',state:'TX'},
    {id:'22222222-2222-4222-8222-222222222222',course_name:'North East At Arroyo Loma Golf Country Club',city:'Example',state:'TX'},
    {id:'33333333-3333-4333-8333-333333333333',course_name:'Arroyo Loma Golf Club',city:'Example',state:'CA'},
    {id:'44444444-4444-4444-8444-444444444444',course_name:'Arroyo Oeste Golf Club',city:'Example',state:'TX'},
  ];
  const provider=new OpenGolfProvider(async input=>{
    const params=new URL(input).searchParams;
    requests.push(Object.fromEntries(params));
    return Response.json(params.get('q')==='Arroyo Loma'?{total:courses.length,courses}:{total:0,courses:[]});
  });
  const result=await provider.search({name:'Arróyo Loma Country Club',state:'TX',near:{latitude:30,longitude:-97},radiusMiles:10});
  assert.deepEqual(result.courses.map(course=>course.id),courses.slice(0,2).map(course=>course.id));
  assert.deepEqual(requests.map(request=>request.q),['Arróyo Loma Country Club','Arroyo Loma']);
  assert.deepEqual(requests.map(({state,lat,lng,radius_mi})=>[state,lat,lng,radius_mi]),[['TX','30','-97','10'],['TX','30','-97','10']]);
  const exact=await provider.search({name:'Arroyo Loma'});
  assert.equal(exact.courses.length,courses.length);
  assert.equal(requests.length,3,'a successful search should not request an alias');
});

test('Browse resolves a city without the state field and searches the national directory',async()=>{
  const requests=[];
  const visual=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval}});
  const {MappedCourseDirectory}=visual.load('soulgolf/fairwaymapper/directory.ts');
  const {OpenGolfProvider}=visual.load('soulgolf/canonical/src/data/openGolf.ts');
  const lookup=async value=>{
    const url=new URL(value);
    requests.push(url);
    if(url.hostname==='tigerweb.geo.census.gov'){
      assert.match(url.searchParams.get('where'),/UPPER\(BASENAME\) = 'THE VILLAGES'/);
      return Response.json({features:url.pathname.includes('/5/query')?[{attributes:{
        BASENAME:'The Villages',STATE:'12',CENTLAT:'28.9033643',CENTLON:'-81.9887395',GEOID:'1271625',
      }}]:[]});
    }
    assert.equal(url.hostname,'api.opengolfapi.org');
    assert.equal(url.searchParams.get('state'),'FL');
    assert.equal(url.searchParams.get('lat'),'28.9033643');
    assert.equal(url.searchParams.get('radius_mi'),'25');
    return Response.json({total:2,courses:[
      {id:'local-layout',course_name:'Saddlebrook Executive',city:'The Villages',state:'FL'},
      {id:'same-name-elsewhere',course_name:'Saddlebrook Resort',city:'Zephyrhills',state:'FL'},
    ]});
  };
  const result=await new MappedCourseDirectory(new OpenGolfProvider(lookup),lookup).search({city:'THE VILLAGES'});
  assert.deepEqual(result.courses.map(course=>course.id),['local-layout']);
  assert.equal(requests.length,3);
  const ambiguous=async value=>{
    const url=new URL(value);
    assert.equal(url.hostname,'tigerweb.geo.census.gov');
    return Response.json({features:url.pathname.includes('/4/query')?['17','29'].map(STATE=>({attributes:{
      BASENAME:'Springfield',STATE,CENTLAT:'39.78',CENTLON:'-89.65',GEOID:STATE+'001',
    }})):[]});
  };
  await assert.rejects(new OpenGolfProvider(ambiguous).search({city:'Springfield'}),/add a state or ZIP code/i);
});

test('a saved public course restores against live identity and can score with pars alone',async()=>{
  const id='22222222-2222-4222-8222-222222222222';
  const saved={key:'course:'+id,name:'Hill Top',city:'The Villages',state:'FL',zip:'32159',source:'course-api'};
  const requests=[];
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout,setInterval},
    env:{EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED:'true',EXPO_PUBLIC_SUPABASE_URL:project},
    supabaseBoundary:{supabaseProjectUrl:project,supabase:{
      auth:{getSession:async()=>({data:{session:{user:{id:memberId}}}})},
      functions:{invoke:async()=>({data:{scorecard:null}})},
    }},
    fetcher:async input=>{
      const url=new URL(input);
      requests.push(url.pathname);
      assert.ok(url.pathname.startsWith('/api/v1/courses/'+id)||url.pathname.startsWith('/v1/courses/'+id));
      if(url.pathname.endsWith('/holes'))return Response.json({holes:Array.from({length:9},(_,i)=>({number:i+1,par:i===7?4:3,yardages:null}))});
      if(url.pathname.endsWith('/tees'))return Response.json({tees:[{tee_name:'White',gender:'Male',par:28,yardage:1347}]});
      return Response.json({course:{id,course_name:saved.name,city:saved.city,state:saved.state,postal_code:saved.zip}});
    },
  });
  const {discoveryCourseForFavorite}=visual.load('soulgolf/memberCourses/favoriteCourses.ts');
  const course=discoveryCourseForFavorite(saved);
  assert.equal(course.course,undefined,'legacy favorites retain the public key without a full course record');
  const {FallbackScorecard}=visual.load('soulgolf/satellite/FallbackScorecard.tsx');
  let card;
  const props={course,memberId,unavailable:'No scorecard',onCard:value=>{card=value;}};
  const render=()=>walk(visual.expand({type:FallbackScorecard,props}));
  for(let tick=0;tick<10;tick++){
    render();
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.deepEqual(requests,[`/api/v1/courses/${id}`,`/v1/courses/${id}/holes`,`/v1/courses/${id}/tees`]);
  assert.equal(card.holes.length,9);
  assert.equal(card.holes[7].par,4);
  assert.ok(card.holes.every(hole=>hole.yards===undefined));
  const {newLocalCourseRound}=visual.load('soulgolf/fieldRound.ts');
  const round=newLocalCourseRound(memberId,card,9);
  assert.equal(round.holes[7].par,4);
  assert.equal(round.holes[7].yards,undefined);
  assert.equal(round.teeId,'opengolfapi');
  const {OpenGolfProvider}=visual.load('soulgolf/canonical/src/data/openGolf.ts');
  const conflicting=new OpenGolfProvider(async ()=>Response.json({course:{
    id,course_name:saved.name,city:'Another City',state:saved.state,
  }}));
  assert.equal(await conflicting.detailForSavedCourse(saved),null);
});

test('public OSM path requires the exact course, hole number, license, and a unique line',async()=>{
  const id='22222222-2222-4222-8222-222222222222';
  const different='33333333-3333-4333-8333-333333333333';
  const visual=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval}});
  const {OpenGolfProvider}=visual.load('soulgolf/canonical/src/data/openGolf.ts');
  const {openGolfHoleDiagram,openGolfCourseIdFromKey}=visual.load('soulgolf/satellite/openGolfHoleDiagrams.ts');
  const line={id:'verified-osm-line',course_id:id,hole_number:2,feature_type:'hole_line',source:'osm',license:'odbl',
    geometry:{type:'LineString',coordinates:[[-81.98,28.91],[-81.978,28.913]]}};
  const normalize=async entries=>new OpenGolfProvider(async input=>{
    const url=new URL(input);
    assert.equal(url.searchParams.get('course'),id);
    assert.equal(url.searchParams.get('hole'),'2');
    return Response.json({attribution:'© OpenStreetMap contributors',features:entries});
  }).holeFeatures(id,2);
  const diagram=openGolfHoleDiagram(id,2,await normalize([line]));
  assert.deepEqual(diagram.paths.get(2),[{latitude:28.91,longitude:-81.98},{latitude:28.913,longitude:-81.978}]);
  assert.equal(diagram.kind,'opengolf-osm');
  assert.equal(openGolfCourseIdFromKey('course:'+id),id);
  assert.equal(openGolfHoleDiagram(id,2,await normalize([line,{...line,id:'second-layout'}])),null);
  assert.deepEqual(await normalize([
    {...line,course_id:different}, {...line,hole_number:3}, {...line,license:'proprietary'},
    {...line,properties:{hole:3}}, {...line,source:'unknown'},
  ]),[]);
});

test('public hole list survives an unavailable tee card',async()=>{
  const id='22222222-2222-4222-8222-222222222222';
  const visual=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval}});
  const {OpenGolfProvider,normalizeCourse}=visual.load('soulgolf/canonical/src/data/openGolf.ts');
  const provider=new OpenGolfProvider(async input=>Response.json(new URL(input).pathname.endsWith('/holes')
    ?{course_id:id,holes:Array.from({length:9},(_,index)=>({hole_number:index+1,par:3}))}
    :{tees:[]}));
  const course=normalizeCourse({id,course_name:'Test Short Course'});
  let availableHoles;
  assert.equal(await provider.playableScorecard(course,undefined,holes=>{availableHoles=holes;}),null);
  assert.deepEqual(availableHoles.map(hole=>hole.number),[1,2,3,4,5,6,7,8,9]);
});

test('declared cards recover empty overflow only when two measured tee columns reconcile',async()=>{
  const {OpenGolfProvider,normalizeCourse}=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval}}).load('soulgolf/canonical/src/data/openGolf.ts');
  const id='22222222-2222-4222-8222-222222222222';
  for(const count of [9,18]){
    const course=normalizeCourse({id,course_name:'Crow Canyon',holes:count});
    const holes=Array.from({length:count},(_,index)=>({
      number:index+1,par:4,stroke_index:count===9?(index+1)*2:index+1,
      yardages:{white:340+index,blue:360+index},
    }));
    const tees=['white','blue'].map(tee=>({
      tee_key:tee,tee_name:tee,gender:'male',par:count*4,
      yardage:holes.reduce((sum,hole)=>sum+hole.yardages[tee],0),
    }));
    const empty=[{number:count+1,par:4},{number:count+2,par:4}];
    let shown;
    const read=(tail,cards=tees)=>new OpenGolfProvider(async input=>Response.json(
      input.endsWith('/holes')?{holes:[...holes,...tail]}:{tees:cards},
    )).playableScorecard(course,undefined,card=>{shown=card;});
    const result=await read(empty);
    assert.equal(result?.tees.length,2);
    assert.equal(shown?.length,count);
    assert.equal(result.tees[0].holes[count-1].yards,339+count);
    assert.deepEqual(result.tees[0].holes.map(hole=>hole.handicap),holes.map((_,index)=>index+1));

    shown=undefined;
    assert.equal(await read(empty,[tees[0],{...tees[1],yardage:tees[1].yardage+1}]),null);
    assert.equal(await read([{...empty[0],tee_yardages:{},yardages:{white:345}},empty[1]]),null);
    assert.equal(await read([{...empty[0],handicap_index:1},empty[1]]),null);
    assert.equal(shown,undefined);
  }
});

test('the Stewart tee picker replaces mismatched public rows with the published club card',async()=>{
  const id='1a020ce0-aa76-456d-b984-bb689b413e46';
  const publicCourse={id,name:'Thistle Golf Club Stewart Course',city:'Sunset Beach',state:'NC',holeCount:9,
    source:'OpenGolfAPI / © OpenStreetMap contributors',demo:false,holes:[],tees:[]};
  const course={key:'course:'+id,name:publicCourse.name,city:publicCourse.city,state:publicCourse.state,
    source:'course-api',course:publicCourse};
  const wrongNine=Array.from({length:9},(_,index)=>({number:index+1,par:4,yardages:{white:350+index}}));
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    env:{EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED:'true',EXPO_PUBLIC_SUPABASE_URL:project},
    supabaseBoundary:{supabaseProjectUrl:project,supabase:{
      auth:{getSession:async()=>({data:{session:{user:{id:memberId}}}})},
      functions:{invoke:async()=>({data:{scorecard:null}})},
    }},
    fetcher:async url=>Response.json(url.endsWith('/holes')?{holes:wrongNine}:
      {tees:[{tee_key:'white',tee_name:'White',gender:'male',par:35,yardage:2894}]}),
  });
  const {FallbackScorecard}=visual.load('soulgolf/satellite/FallbackScorecard.tsx');
  const {reviewedClubScorecard}=visual.load('soulgolf/satellite/reviewedClubScorecards.ts');
  const {newLocalCourseRound}=visual.load('soulgolf/fieldRound.ts');
  let published, started, unverified;
  const props={course,memberId,unavailable:'Missing card',onCard:card=>{published=card;},
    onPlay:card=>{started=card;},onPublicHoles:holes=>{unverified=holes;}};
  const render=()=>walk(visual.expand({type:FallbackScorecard,props}));
  for(let tick=0;tick<8;tick++){
    render();
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.ok(unverified?.every(hole=>hole.par===undefined&&hole.strokeIndex===undefined));
  assert.equal(published?.provider,'ClubScorecard');
  assert.equal(published.holes.length,9);
  render().find(node=>node.props?.accessibilityLabel==='Choose a tee box').props.onPress();
  render().find(node=>node.type==='Pressable'&&copy(walk(node))==='White · Men').props.onPress();
  assert.match(copy(render()),/2,894 yd total/);
  assert.match(copy(render()),/Thistle Golf Club · Stewart scorecard/);
  render().find(node=>node.props?.accessibilityLabel==='Start Round').props.onPress();
  const round=newLocalCourseRound(memberId,started,9);
  assert.equal(round?.teeId,'club-scorecard');
  assert.equal(round.holes[0].yards,317);
  assert.equal(round.holes[2].par,3);
  assert.equal(round.holes[2].strokeIndex,6);
  assert.equal(reviewedClubScorecard({...publicCourse,city:'Pinehurst'}),null);
  assert.equal(reviewedClubScorecard({...publicCourse,id:'22222222-2222-4222-8222-222222222222'}),null);
});

test('a putting course retains its numbered holes without field tee facts',async()=>{
  const {OpenGolfProvider,normalizeCourse}=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval}}).load('soulgolf/canonical/src/data/openGolf.ts');
  const id='22222222-2222-4222-8222-222222222222';
  const course=normalizeCourse({id,course_name:'Fixture Putting Course',holes:9});
  const rows=Array.from({length:18},(_,index)=>({
    number:index+1,par:2,handicap_index:index+1,yardages:{back:20},
  }));
  const provider=new OpenGolfProvider(async input=>Response.json(input.endsWith('/holes')
    ?{holes:rows}:{tees:[{tee_name:'Back',gender:'male',par:36}]}));
  let holes;
  assert.equal(await provider.playableScorecard(course,undefined,value=>{holes=value;}),null);
  assert.deepEqual(holes?.map(hole=>hole.number),rows.map(row=>row.number));
  assert.ok(holes.every(hole=>hole.par===undefined&&hole.teeYardages===undefined&&hole.strokeIndex===undefined));
});

test('named nines use their distinct labels inside one published facility boundary',async()=>{
  const id='99999999-9999-4999-8999-999999999999';
  const course={key:'course:'+id,name:'Fieldstone Golf Club MacKinnon Course',city:'Lady Lake',state:'FL',
    source:'course-api',course:{holeCount:9}};
  const boundary={id:55,type:'relation',tags:{name:'Fieldstone Golf Club',leisure:'golf_course',
    'addr:city':course.city,'addr:state':course.state},
    bounds:{minlat:28.94,minlon:-81.96,maxlat:28.95,maxlon:-81.95}};
  const named=(label,offset)=>Array.from({length:9},(_,index)=>({
    id:offset+index,type:'way',
    tags:{name:label+' - Hole '+(index+1)+' - 175 yards',golf:'hole',ref:String((index+7)%9+1),par:'3'},
    geometry:[{lat:28.942,lon:-81.955+index/10000},{lat:28.9435,lon:-81.954+index/10000}],
  }));
  const selected=named('McKinnon',100);
  const neighboring=named('North',200);
  const requests=[];
  const visual=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval},fetcher:async input=>{
    const query=new URL(input).searchParams.get('data');
    requests.push(query);
    if(query.includes('out tags bb'))return Response.json({elements:[boundary]});
    return Response.json({elements:[...selected,...neighboring]});
  }});
  const {readDirectoryOsmCourseLayout}=visual.load('soulgolf/satellite/osmHoleLayouts.ts');
  const layout=await readDirectoryOsmCourseLayout(course);
  assert.deepEqual(layout?.holeNumbers,[1,2,3,4,5,6,7,8,9]);
  assert.equal(layout?.sourceURL,'https://www.openstreetmap.org/relation/55');
  assert.deepEqual(layout?.paths.get(1)[0],{latitude:28.942,longitude:-81.955});
  assert.match(requests[1],/rel\(55\);map_to_area/);

  const different={...course,key:'course:77777777-7777-4777-8777-777777777777'};
  selected.push({...selected[5],id:300});
  assert.equal(await readDirectoryOsmCourseLayout(different),null);
});

test('two directory labels can use the same shared facility when their card matches independent route tags',async()=>{
  const id='33333333-3333-4333-8333-333333333333';
  const course={key:'course:'+id,name:'Pine Hill At Pine Hill Rock Ridge Golf Course',city:'Bend',state:'OR',source:'course-api'};
  const facility={id:90,type:'relation',tags:{name:'Pine Hill & Rock Ridge Golf Course',leisure:'golf_course'},
    bounds:{minlat:44.04,minlon:-121.32,maxlat:44.05,maxlon:-121.31}};
  const rows=Array.from({length:9},(_,index)=>({number:index+1,par:4,stroke_index:index+1,yardages:{white:350}}));
  const routes=rows.map(hole=>({type:'way',id:100+hole.number,
    tags:{golf:'hole',ref:String(hole.number),par:'4',handicap:String(hole.stroke_index)},
    geometry:[{lat:44.042,lon:-121.315},{lat:44.044,lon:-121.314}]}));
  routes[8].tags.handicap='10';
  const visual=programVisualSource(390,844,undefined,{timers:{setTimeout,setInterval},fetcher:async input=>{
    const url=new URL(input);
    const query=url.searchParams.get('data');
    if(query){
      if(query.includes('map_to_area'))return Response.json({elements:routes});
      if(query.includes('around:'))return Response.json({elements:[facility]});
      return Response.json({elements:[]});
    }
    if(url.pathname.endsWith('/holes'))return Response.json({holes:rows});
    if(url.pathname.endsWith('/tees'))return Response.json({tees:[{tee_name:'White',gender:'male',par:36,yardage:3150}]});
    return Response.json({id,course_name:course.name,city:course.city,state:course.state,
        holes:9,lat:44.045,lng:-121.315});
  }});
  const {readDirectoryOsmCourseLayout}=visual.load('soulgolf/satellite/osmHoleLayouts.ts');
  const card=await readDirectoryOsmCourseLayout(course);
  assert.deepEqual(card?.holeNumbers,[1,2,3,4,5,6,7,8]);
  assert.equal(card?.sourceURL,'https://www.openstreetmap.org/way/101');
});

test('alternate map routing verifies a rotated nine against two independent yardage columns',()=>{
  const visual=programVisualSource();
  const {verifiedNineOrder}=visual.load('soulgolf/satellite/golfbertCourseRoutes.ts');
  const {pairMapForHole}=visual.load('soulgolf/satellite/golfbertPreview.ts');
  const pars=[3,4,3,4,3,3,3,4,3,3,3,3,4,4,3,4,4,5];
  const cards=[
    [147,339,171,313,160,190,125,342,170,161,152,150,342,329,151,373,310,505],
    [135,328,154,297,135,182,115,319,140,140,135,138,326,315,137,362,277,473],
  ].map(yards=>yards.map((value,index)=>({number:index+1,par:pars[index],yards:value})));
  const current=cards.map(card=>[card[8],...card.slice(0,8)].map((hole,index)=>({...hole,number:index+1})));
  const verified=verifiedNineOrder(current,cards);
  assert.deepEqual(verified,[9,1,2,3,4,5,6,7,8]);
  assert.equal(verifiedNineOrder([current[0]],cards),undefined);
  const chosen=[{id:123,label:'Test course',teeOffset:9,holeOrder:verified}];
  assert.equal(pairMapForHole(chosen,10).hole,9);
  assert.equal(pairMapForHole(chosen,11).hole,1);
  const conflicting=current.map(card=>card.map(hole=>hole.number===4?{...hole,par:5}:hole));
  assert.equal(verifiedNineOrder(conflicting,cards),undefined);
});

test('duplicate records with equivalent tee columns select the fuller verified map even when tee labels differ',async()=>{
  const course={label:'Cedar Ridge Golf Club',city:'Salem',state:'OR',zip:'97301'};
  const recordIds=[87210,87211];
  const rows=recordIds.map((id,index)=>({course:{...course,id},cards:[0,1].map(column=>({
    courseId:'golfbert-preview-'+id,courseName:course.label,teeName:[['Blue','White'],['Championship','Players']][index][column],
    holes:Array.from({length:18},(_,hole)=>({number:hole+1,par:4,yards:320+hole*3+column*25})),
  }))}));
  for(const conflict of [false,true]){
    const calls=[];
    const supabase={functions:{invoke:async(_endpoint,{body})=>{
      calls.push(body);
      if(body.action==='mapped-holes')return {data:{courseId:'golfbert-preview-'+body.courseId,
        holes:Array.from({length:body.courseId===recordIds[0]?17:18},(_,i)=>i+1)}};
      assert.equal(body.action,'hole-map');
      return {data:{courseId:'golfbert-preview-'+body.courseId,hole:body.hole,tee,
        green:conflict&&body.courseId===recordIds[0]?{...green,longitude:green.longitude+.01}:green,surfaces:shapes}};
    }}};
    const visual=programVisualSource(390,844,undefined,{supabaseBoundary:{supabase,supabaseProjectUrl:project}});
    const {resolveGolfbertRecordWithMaps}=visual.load('soulgolf/satellite/golfbertPreview.ts');
    const verified=await resolveGolfbertRecordWithMaps(rows,new AbortController().signal);
    assert.deepEqual(verified.map(row=>row.course.id),conflict?recordIds:[recordIds[1]]);
    assert.equal(calls.filter(call=>call.action==='mapped-holes').length,2);
  }
});

test('unnamed provider rotations fill only the independently matched nines of any selected layout',async()=>{
  const id='b9999999-2222-4222-8222-222222222222',providerId=87643;
  const facility='Cedar Ridge Golf Club';
  const pars=[3,4,5,4,3,4,5,4,4,4,5,4,3,5,4,4,3,4];
  const columns=[
    [142,331,513,351,163,359,483,372,385,347,503,392,174,490,317,348,159,401],
    [130,307,478,330,142,335,450,341,353,324,478,358,153,469,288,319,141,371],
  ];
  const cards=columns.map((yards,index)=>({courseId:'golfbert-preview-'+providerId,courseName:facility,teeName:index?'White':'Blue',
    holes:yards.map((value,hole)=>({number:hole+1,par:pars[hole],yards:value}))}));
  const course={key:'course:'+id,name:'Lake Cedar At '+facility,city:'Salem',state:'OR',zip:'97301',countryCode:'US',
    course:{location:tee},source:'course-api'};
  const supabase={functions:{invoke:async(_endpoint,{body})=>{
    if(body.action==='search')return {data:{courses:[{id:providerId,label:facility,city:course.city,state:course.state,zip:course.zip}]}};
    if(body.action==='tees')return {data:{courseId:'golfbert-preview-'+providerId,cards}};
    assert.equal(body.action,'hole-map');
    return {data:{courseId:'golfbert-preview-'+providerId,hole:body.hole,tee,green,surfaces:shapes}};
  }}};
  const visual=programVisualSource(390,844,undefined,{supabaseBoundary:{supabase,supabaseProjectUrl:project}});
  const {resolveGolfbertCourseRoutes}=visual.load('soulgolf/satellite/golfbertCourseRoutes.ts');
  const {pairMapForHole}=visual.load('soulgolf/satellite/golfbertPreview.ts');
  const evidence={provider:'OpenGolfAPI',id,location:tee,tees:cards};
  const routes=await resolveGolfbertCourseRoutes(course,evidence,new AbortController().signal);
  assert.equal(routes.length,2);
  assert.deepEqual(Array.from({length:18},(_,i)=>pairMapForHole(routes,i+1)?.hole),Array.from({length:18},(_,i)=>i+1));
  const different={...evidence,tees:cards.map(card=>({...card,holes:card.holes.map((hole,i)=>
    i<9?{...hole,yards:hole.yards+140}:hole)}))};
  const partial=await resolveGolfbertCourseRoutes(course,different,new AbortController().signal);
  assert.equal(partial.length,1);
  assert.equal(pairMapForHole(partial,1),undefined);
  assert.equal(pairMapForHole(partial,10)?.hole,10);
  assert.equal(pairMapForHole(partial,18)?.hole,18);
});

test('the main hole list and preview use the verified provider number while displaying current round numbering',async()=>{
  const id='22222222-2222-4222-8222-222222222222',providerId=9287;
  const name='Juniper Golf Club',city='Sample City',location={latitude:37.45,longitude:-120.18};
  const key='course:'+id;
  const pars=[3,4,3,4,3,3,3,4,3,4,5,4,3,4,3,4,4,5];
  const columns=[
    [147,339,171,313,160,190,125,342,170,316,502,355,164,368,149,337,314,512],
    [135,328,154,297,135,182,115,319,140,307,475,339,139,340,135,315,298,470],
  ];
  const older=columns.map((column,index)=>({courseId:'golfbert-preview-'+providerId,teeName:index?'White':'Blue',
    holes:column.map((yards,i)=>({number:i+1,par:pars[i],yards}))}));
  const order=[8,0,1,2,3,4,5,6,7];
  const current=order.map((old,i)=>({hole_number:i+1,par:pars[old],yardages:{Blue:columns[0][old],White:columns[1][old]}}));
  const totals=['Blue','White'].map(tee_name=>({tee_name,gender:'Male',
    yardage:current.reduce((total,hole)=>total+hole.yardages[tee_name],0)}));
  const mapped=hole=>({courseId:'golfbert-preview-'+providerId,hole,tee,green,surfaces:shapes});
  const calls=[];
  const supabase={auth:{getSession:async()=>({data:{session:{user:{id:memberId}}}})},functions:{
    invoke:async(endpoint,{body})=>{
      calls.push(body);
      if(endpoint==='soulgolf-scorecard')return {data:{scorecard:null}};
      if(body.action==='search')return {data:{courses:body.name==='juniper of Sample City'?
        [{id:providerId,label:'Juniper of Sample City Golf Club',city,state:'CA',zip:'95222'}]:[]}};
      if(body.action==='tees')return {data:{courseId:'golfbert-preview-'+providerId,cards:older}};
      if(body.action==='hole-map')return {data:mapped(body.hole)};
      return {data:{courseId:'golfbert-preview-'+providerId,previews:body.holes.map(number=>({number,map:mapped(number)}))}};
    },
  }};
  const visual=programVisualSource(390,844,undefined,{effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    env:{EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED:'true',EXPO_PUBLIC_SUPABASE_URL:project},
    supabaseBoundary:{supabase,supabaseProjectUrl:project},fetcher:async input=>{
      const p=new URL(input).pathname;
      if(p.endsWith('/holes'))return Response.json({course_id:id,holes:current});
      if(p.endsWith('/tees'))return Response.json({course_id:id,tees:totals});
      if(p.endsWith('/features'))return Response.json({features:[]});
      assert.equal(p,'/api/v1/courses/'+id);
      return Response.json({id,course_name:name,city,state:'CA',postal_code:'95222',lat:location.latitude,lng:location.longitude});
    },
  });
  const {CourseExperience}=visual.load('soulgolf/satellite/CourseExperience.tsx');
  const props={course:{key,source:'course-api',name,city,state:'CA'},map:null,onBack(){},
    targetMemberScope:memberId,currentMember:()=>memberId,memberSessionCurrent:()=>true};
  async function settle(){
    let nodes;
    for(let i=0;i<22;i++){
      nodes=walk(visual.expand({type:CourseExperience,props}));
      visual.flushEffects();
      await new Promise(resolve=>setImmediate(resolve));
    }
    return nodes;
  }
  const list=await settle();
  assert.ok(list.some(node=>node.props?.accessibilityLabel==='Hole 1 map thumbnail · Golfbert'));
  list.find(node=>node.props?.testID==='hole-row-1').props.onPress();
  const detail=await settle();
  assert.ok(detail.some(node=>node.props?.testID==='golfbert-hole-diagram'));
  assert.match(copy(detail),/Juniper Golf Club · Hole\s1/);
  assert.ok(calls.some(body=>body.action==='hole-map'&&body.hole===9));
  assert.ok(!calls.some(body=>body.teeName),'published tee colors did not select a legacy provider tee');
});

test('an unavailable public map stays scorecard-only while a server outage can be retried',async()=>{
  const id='22222222-2222-4222-8222-222222222222';
  let responseStatus=503;
  let requests=0;
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    nativeOverrides:{UIManager:{hasViewManagerConfig:()=>false}},
    fetcher:async input=>{
      const url=new URL(input);
      if(url.pathname.endsWith('/courses/'+id))return Response.json({id,name:'Example Course'});
      assert.equal(url.searchParams.get('course'),id);
      assert.equal(url.searchParams.get('hole'),'2');
      requests++;
      return Response.json({features:[]},{status:responseStatus});
    },
  });
  const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
  const props={courseId:'course:'+id,courseName:'Example Course',hole:2,par:3,yards:190,
    teeName:'Black',publicGeometryCourseId:id,holeActions:[{label:'Score',glyph:'Score',onPress(){}}]};
  async function settle(){
    let nodes;
    for(let tick=0;tick<8;tick++){
      nodes=walk(visual.expand({type:ScorecardHoleAerial,props}));
      visual.flushEffects();
      await new Promise(resolve=>setImmediate(resolve));
    }
    return nodes;
  }
  let detail=await settle();
  assert.match(copy(detail),/Map temporarily unavailable/);
  responseStatus=200;
  detail.find(node=>node.type==='Pressable'&&copy(walk(node))==='Retry map').props.onPress();
  detail=await settle();
  assert.match(copy(detail),/Scorecard view/);
  assert.doesNotMatch(copy(detail),/Retry map/);
  assert.ok(detail.some(node=>node.props?.accessibilityLabel==='Score'));
  assert.equal(requests,2);
});


test('a scorecard-only hole keeps its published yardage and score controls without mounting a course map',async()=>{
  const id='11222333-1111-4111-8111-111111111111';
  const visual=programVisualSource(390,844,undefined,{effects:true,
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
    fetcher:async url=>{
      if(new URL(url).pathname.endsWith('/courses/'+id))return Response.json({
        id,course_name:'Example Mountain Course',city:'Sample City',state:'NY',lat:44.28,lng:-73.96,
      });
      return Response.json({features:[],elements:[]});
    },
  });
  const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
  let scored=0;
  let gpsReads=0;
  const props={courseId:'course:'+id,courseName:'Example Mountain Course',publicGeometryCourseId:id,
    hole:1,par:4,yards:307,teeName:'White',strokeIndex:7,fitAvailableHeight:true,readFix:async()=>{gpsReads++;return null;},
    holeActions:[
      {label:'Score Hole 1',glyph:'Score',onPress:()=>scored++},
      {label:'Next hole',glyph:'›',onPress(){}},
    ]};
  let nodes;
  for(let tick=0;tick<8;tick++){
    nodes=walk(visual.expand({type:ScorecardHoleAerial,props}));
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.match(copy(nodes),/White tee · Par 4 · 307 yd from tee · Hcp 7/);
  assert.match(copy(nodes),/This hole doesn’t have a map yet/);
  assert.ok(!nodes.some(node=>['NativeGoogleMap','NativeGooglePolyline','NativeGoogleMarker'].includes(node.type)));
  assert.ok(!nodes.some(node=>node.props?.testID==='hole-distance-panel'));
  assert.ok(!nodes.some(node=>node.props?.accessibilityLabel==='Enable live GPS'));
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Next hole'));
  nodes.find(node=>node.props?.accessibilityLabel==='Score Hole 1').props.onPress();
  assert.equal(scored,1);
  assert.equal(gpsReads,0);
});

test('the full hole viewer shows a wide satellite view only after opening Overview',async()=>{
  const position={latitude:37.45,longitude:-120.18};
  const base={key:'generic-facility',name:'Generic Club',city:'Sample City',state:'CA',source:'course-api'};
  const course={...base,course:{...base,id:base.key,demo:false,holes:[],tees:[],
    location:position,locationSource:'Verified public directory'}};
  const localTee={courseId:course.key,courseName:course.name,teeName:'White',
    holes:[1,2,3].map(number=>({number,par:4,yards:320}))};
  const visual=programVisualSource(390,844,undefined,{effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
  });
  const {SatelliteCourseScreen}=visual.load('soulgolf/satellite/SatelliteCourseScreen.tsx');
  let scoreHole;
  const props={course,map:null,localTee,onBack(){},initialMode:'hole',initialHoleNumber:2,
    onManualScoring:hole=>{scoreHole=hole;}};
  const render=()=>walk(visual.expand({type:SatelliteCourseScreen,props}));
  render();
  visual.flushEffects();
  await new Promise(resolve=>setImmediate(resolve));
  let nodes=render();
  assert.match(copy(nodes),/This hole doesn’t have a map yet/);
  assert.ok(!nodes.some(node=>node.type==='NativeGoogleMap'));
  nodes.find(node=>node.props?.accessibilityLabel==='Manual Scoring').props.onPress();
  assert.equal(scoreHole,2);
  nodes.find(node=>node.props?.accessibilityLabel==='Course overview').props.onPress();
  nodes=render();
  const map=nodes.find(node=>node.type==='NativeGoogleMap');
  assert.deepEqual(map.props.initialCamera.center,position);
  assert.equal(map.props.scrollEnabled,true);
  assert.match(copy(nodes),/Course-level satellite view/);
  assert.doesNotMatch(copy(nodes),/Calculated distances/);
  assert.ok(!nodes.some(node=>['NativeGoogleMarker','NativeGooglePolyline'].includes(node.type)));
  nodes.find(node=>node.props?.accessibilityLabel==='Return to Hole 2').props.onPress();
  nodes=render();
  assert.ok(!nodes.some(node=>node.type==='NativeGoogleMap'));
  assert.match(copy(nodes),/This hole doesn’t have a map yet/);
});

test('a saved course overview recovers a center only from the same verified course identity',async()=>{
  const id='f1234321-1111-4111-8111-111111111111';
  const point={latitude:44.28,longitude:-73.96};
  const course={key:'course:'+id,name:'Confirmed Course',city:'Sample City',state:'NY',source:'course-api'};
  for(const matches of [true,false]){
    const visual=programVisualSource(390,844,undefined,{effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
      nativeOverrides:{
        NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
        UIManager:{hasViewManagerConfig:value=>value==='AIRGoogleMap'},
      },
      fetcher:async url=>{
        const target=new URL(url);
        if(target.pathname.endsWith('/courses/'+id))return Response.json({id,
          course_name:matches?course.name:'Adjacent Course',city:course.city,state:course.state,
          lat:point.latitude,lng:point.longitude});
        return Response.json({features:[],elements:[]});
      },
    });
    const {SatelliteCourseScreen}=visual.load('soulgolf/satellite/SatelliteCourseScreen.tsx');
    const props={course,map:null,onBack(){},initialMode:'overview'};
    let nodes;
    for(let tick=0;tick<8;tick++){
      nodes=walk(visual.expand({type:SatelliteCourseScreen,props}));
      visual.flushEffects();
      await new Promise(resolve=>setImmediate(resolve));
    }
    const map=nodes.find(node=>node.type==='NativeGoogleMap');
    if(matches)assert.deepEqual(map?.props.initialCamera.center,point);
    else assert.equal(map,undefined);
  }
});

test('a public path supports a movable ball before satellite tiles load and then fills the hole view',async()=>{
  const id='22222222-2222-4222-8222-222222222222';
  const line={id:'verified-osm-line',course_id:id,hole_number:2,feature_type:'hole_line',source:'osm',license:'odbl',
    geometry:{type:'LineString',coordinates:[[-81.98,28.91],[-81.978,28.913]]}};
  for(const configured of [false,true]){
    const visual=programVisualSource(390,844,undefined,{
      effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
      nativeOverrides:{
        NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured})}},
        UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
      },
      fetcher:async()=>Response.json({features:[line]}),
    });
    const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
    const props={courseId:'course:'+id,hole:2,par:3,yards:190,teeName:'Black',publicGeometryCourseId:id,
      fitAvailableHeight:true,holeActions:[{label:'Score',glyph:'Score',onPress(){}},{label:'Next hole',glyph:'›',onPress(){}}]};
    const render=()=>walk(visual.expand({type:ScorecardHoleAerial,props}));
    let nodes;
    for(let tick=0;tick<8;tick++){
      nodes=render();
      visual.flushEffects();
      await new Promise(resolve=>setImmediate(resolve));
    }
    assert.ok(nodes.some(node=>node.props?.testID==='hole-shot-track'));
    assert.doesNotMatch(copy(nodes),/Approximate playing path/);
    assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Score'));
    const satellite=nodes.find(node=>node.type==='NativeGoogleMap');
    assert.equal(!!satellite,configured);
    if(satellite){
      assert.ok(satellite.props.initialCamera.heading<90||satellite.props.initialCamera.heading>270);
      nodes.find(node=>node.props?.testID==='hole-preview-frame').props.onLayout({nativeEvent:{layout:{width:252,height:570}}});
      nodes=render();
      const fitted=nodes.find(node=>node.type==='NativeGoogleMap');
      assert.ok(fitted.props.style.height>500);
      assert.ok(fitted.props.style.width>230);
      fitted.props.onMapLoaded();
      nodes=render();
      assert.match(copy(nodes),/Approximate playing path/);
      assert.ok(!nodes.some(node=>node.props?.testID==='hole-shot-track'));
      assert.equal((copy(nodes).match(/© OpenStreetMap contributors/g)??[]).length,1);
      assert.doesNotMatch(copy(nodes),/Scorecard view/);
      const teeMarker=nodes.find(node=>node.type==='NativeGoogleMarker'&&
        node.props.accessibilityLabel==='Approximate tee position');
      assert.deepEqual(teeMarker?.props.coordinate,{latitude:28.91,longitude:-81.98});
      assert.ok(nodes.some(node=>node.type==='NativeGooglePolyline'));
      assert.ok(!nodes.some(node=>node.props?.accessibilityLabel==='Your GPS position'));
    }
  }
});

test('a static aerial uses published tee yardage and yields to a verified live hole map',async()=>{
  const id='99222222-2222-4222-8222-222222222222';
  const imageryCredit='State aerial imagery';
  const line={id:'fixture-exact-hole',course_id:id,hole_number:5,feature_type:'hole_line',source:'osm',license:'odbl',
    geometry:{type:'LineString',coordinates:[[-81.98,28.91],[-81.978,28.913]]}};
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
    fetcher:async()=>Response.json({features:[line]}),
  });
  const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
  const props={courseId:'course:'+id,hole:5,par:4,yards:335,teeName:'Blue',fitAvailableHeight:true,
    reviewedImage:1,reviewedAttribution:imageryCredit};
  const render=()=>walk(visual.expand({type:ScorecardHoleAerial,props}));
  let nodes=render();
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='From tee 335 yards, published tee yardage'));
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Aerial image of Hole 5'));
  assert.equal(nodes.some(node=>node.type==='NativeGoogleMap'),false);
  props.publicGeometryCourseId=id;
  for(let tick=0;tick<8;tick++){
    nodes=render();
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Aerial image of Hole 5'));
  nodes.find(node=>node.type==='NativeGoogleMap').props.onMapLoaded();
  nodes=render();
  assert.equal(nodes.some(node=>node.props?.accessibilityLabel==='Aerial image of Hole 5'),false);
  assert.ok(nodes.some(node=>node.type==='NativeGoogleMarker'&&node.props.draggable));
});

test('Stony Ford Hole 4 renders a movable route even when the published tee starts closer to the green', async()=>{
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
  });
  const stony=JSON.parse(fs.readFileSync(new URL('../soulgolf/fairwaymapper/data/stony-ford.json',import.meta.url)));
  const line=stony.features.find(feature=>feature.tags.golf==='hole'&&feature.tags.ref==='4');
  const path=line.points.map(([longitude,latitude])=>({latitude,longitude}));
  const layout={kind:'fairwaymapper-osm',sourceHash:stony.sourceResponseSHA256,sourceURL:stony.sourceURL,
    attribution:stony.attribution,holeNumbers:[4],paths:new Map([[4,path]])};
  const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
  const props={courseId:'stony-fixture',courseName:'Stony Ford Golf Course',hole:4,par:3,
    yards:190,strokeIndex:17,teeName:'White',holeLayout:layout,
    holeActions:[{label:'Score',glyph:'Score',onPress(){}}]};
  const render=()=>walk(visual.expand({type:ScorecardHoleAerial,props}));
  for(let tick=0;tick<6;tick++){
    render();
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  const nodes=render();
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Card tee 190 yards, published tee yardage'));
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Green ref. 243 yards, estimated map distance'));
  const label='Selected touch target; drag to reposition';
  const ball=nodes.find(node=>node.props?.accessibilityLabel===label);
  assert.ok(ball?.props.draggable);
  const target={latitude:41.47475,longitude:-74.2809};
  ball.props.onDragEnd({nativeEvent:{coordinate:target}});
  const moved=render();
  assert.deepEqual(moved.find(node=>node.props?.accessibilityLabel===label).props.coordinate,target);
  assert.ok(moved.some(node=>node.type==='NativeGooglePolyline'&&
    node.props.coordinates.some(point=>point.latitude===target.latitude&&point.longitude===target.longitude)));
  assert.doesNotMatch(copy(moved),/No yardage/);
  assert.match(copy(moved),/From ball/);
});

test('all reviewed Forest aerials bind to a track and the ball on Hole 2 updates the remaining yardage',()=>{
  const visual=programVisualSource(390,844);
  const {findReviewedHoleThumbnails}=visual.load('soulgolf/satellite/reviewedHoleThumbnails.ts');
  const forest=findReviewedHoleThumbnails({provider:'GolfCourseAPI',id:'vvg9vsa7'});
  assert.equal(Object.keys(forest.tracks).length,18);
  for(const [hole,path] of Object.entries(forest.tracks)){
    assert.ok(forest.images[hole]);
    assert.ok(path[0][1]>path.at(-1)[1]);
    assert.ok(path.every(row=>row.length===2&&row.every(value=>value>=0&&value<=1)));
  }
  const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
  const props={courseId:'forest-fixture',courseName:'Forest Course',hole:2,par:4,yards:430,teeName:'Black',
    reviewedImage:forest.images[2],reviewedTrack:forest.tracks[2],reviewedAttribution:forest.attribution};
  const render=()=>walk(visual.expand({type:ScorecardHoleAerial,props}));
  const ball=()=>render().find(node=>node.props?.testID==='hole-shot-track');
  assert.equal(ball().props.accessibilityValue.text,'≈215 yd left');
  ball().props.onAccessibilityAction({nativeEvent:{actionName:'increment'}});
  assert.equal(ball().props.accessibilityValue.now,55);
  assert.match(ball().props.accessibilityValue.text,/^≈19[34] yd left$/);
  assert.ok(render().some(node=>node.props?.accessibilityLabel==='From tee 430 yards, published tee yardage'));
});

test('a hole with no map or published length can plan from a player-entered distance',()=>{
  const visual=programVisualSource(390,844);
  const {HoleMapNotice}=visual.load('soulgolf/satellite/HoleMapNotice.tsx');
  const props={allowPlanner:true};
  const render=()=>walk(visual.expand({type:HoleMapNotice,props}));
  let nodes=render();
  assert.ok(!nodes.some(node=>node.props?.testID==='hole-shot-track'));
  nodes.find(node=>node.props?.accessibilityLabel==='Hole yardage for shot planning').props.onChangeText('380');
  nodes=render();
  nodes.find(node=>node.props?.testID==='scorecard-shot-planner').props.onLayout({nativeEvent:{layout:{width:230}}});
  const ball=render().find(node=>node.props?.testID==='hole-shot-track');
  assert.equal(ball.props.accessibilityValue.text,'190 yd left');
  ball.props.onResponderMove({nativeEvent:{locationX:115,locationY:26}});
  assert.ok(render().find(node=>node.props?.testID==='hole-shot-track').props.accessibilityValue.now>85);
  assert.ok(!render().some(node=>node.type==='NativeGoogleMap'));
});

test('the Watch descriptor stays on the selected numbered public hole, with bundled Forest photos where reviewed',()=>{
  const visual=programVisualSource(390,844);
  const {manualWatchHoleImage}=visual.load('soulgolf/satellite/manualWatchHoleImage.ts');
  const {findReviewedHoleThumbnails}=visual.load('soulgolf/satellite/reviewedHoleThumbnails.ts');
  const forest=findReviewedHoleThumbnails({provider:'GolfCourseAPI',id:'vvg9vsa7'});
  const path=[{latitude:41.472,longitude:-74.281},{latitude:41.475,longitude:-74.280}];
  const deadline=Date.now()+60_000;
  const layout={kind:'fairwaymapper-osm',expiresAt:deadline,holeNumbers:[4],paths:new Map([[4,path]])};
  const photo=JSON.parse(manualWatchHoleImage(4,layout,undefined,deadline-1));
  assert.equal(photo.hole,4);
  assert.equal(photo.expiresAt,deadline);
  assert.equal(photo.source,'fairwaymapper');
  assert.equal(photo.photo.extent.length,4);
  assert.ok(photo.track[0][1]>photo.track.at(-1)[1]);
  assert.equal(manualWatchHoleImage(5,layout,undefined),undefined);
  assert.equal(manualWatchHoleImage(4,{...layout,ambiguousHoleNumbers:[4]},undefined),undefined);
  assert.equal(manualWatchHoleImage(4,{...layout,kind:'owner-osm-layout'},undefined),undefined);
  assert.equal(manualWatchHoleImage(4,layout,undefined,deadline),undefined);
  assert.deepEqual(JSON.parse(manualWatchHoleImage(2,layout,forest)),{source:'reviewed',hole:2,asset:'forest-course'});
});

test('two verified Otterkill aliases retain the provider record with five complete tee cards',()=>{
  const visual=programVisualSource(390,844);
  const {golfbertPairSearch,matchingGolfbertCourses,preferGolfbertRecordWithTeeCards}=visual.load('soulgolf/satellite/golfbertPreview.ts');
  const course={name:'The Country Club at Otterkill',city:'Campbell Hall',state:'NY',zip:'10916'};
  const [empty,complete]=[13084,13931].map(id=>({
    id,label:'Otterkill Golf & Country Club',city:'Campbell Hall',state:'NY',zip:'10916',
  }));
  const rivals=[
    {...complete,id:501,zip:'10917'},
    {...complete,id:502,label:'Otterkill North Golf Club'},
  ];
  assert.equal(golfbertPairSearch(course.name),undefined);
  const matches=matchingGolfbertCourses(course,[empty,complete,...rivals]);
  assert.deepEqual([...matches.map(record=>record.id)],[13084,13931]);
  const cards=['Blue','White','Yellow','Red','Green'].map((teeName,index)=>({
    courseId:'golfbert-preview-13931',courseName:complete.label,teeName,
    holes:Array.from({length:18},(_,hole)=>({number:hole+1,par:4,yards:360+index,handicap:hole+1})),
  }));
  const verified=preferGolfbertRecordWithTeeCards([{course:empty,cards:[]},{course:complete,cards}]);
  assert.equal(verified.length,1);
  assert.equal(verified[0].course.id,13931);
  assert.equal(verified[0].cards.length,5);
  assert.equal(matchingGolfbertCourses({...course,zip:undefined},[empty,complete]).length,0);
});

test('phone map descriptors retain the same verified route and target for every supported hole number',()=>{
  const visual=programVisualSource(390,844);
  const {manualWatchHoleImage}=visual.load('soulgolf/satellite/manualWatchHoleImage.ts');
  const {findReviewedHoleThumbnails}=visual.load('soulgolf/satellite/reviewedHoleThumbnails.ts');
  const forest=findReviewedHoleThumbnails({provider:'GolfCourseAPI',id:'vvg9vsa7'});
  const start={latitude:33.74,longitude:-78.84};
  const end={latitude:33.743,longitude:-78.8375};
  const ball={latitude:33.742,longitude:-78.839};
  const previousLayout={kind:'fairwaymapper-osm',paths:new Map([[3,[
    {latitude:41.472,longitude:-74.281},{latitude:41.475,longitude:-74.28},
  ]]])};
  const differentSource=JSON.parse(manualWatchHoleImage(3,previousLayout,undefined));
  for(const hole of Array.from({length:18},(_,index)=>index+1)){
    const map={golfbert:{path:[start,end]},target:ball,yardage:{greenYards:182,greenFrom:'ball'}};
    const descriptor=JSON.parse(manualWatchHoleImage(hole,previousLayout,undefined,Date.now(),map));
    assert.equal(descriptor.hole,hole);
    assert.equal(descriptor.source,'golfbert');
    assert.ok(descriptor.track[0][1]>descriptor.track.at(-1)[1]);
    assert.ok(descriptor.target.every(n=>n>0&&n<1));
    assert.notDeepEqual(descriptor.photo.extent,differentSource.photo.extent);
    assert.deepEqual(JSON.parse(manualWatchHoleImage(hole,undefined,forest)),{source:'reviewed',hole,asset:'forest-course'});
  }
  assert.equal(manualWatchHoleImage(19,previousLayout,undefined),undefined);
});

test('an exact public hole fetches a sharp attributed crop when imagery is available',async()=>{
  const requests=[];
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    fetcher:async url=>{
      requests.push(new URL(url));
      return Response.json({value:'104, 130, 93, 155'});
    },
  });
  const {PublicHoleAerialPhoto}=visual.load('soulgolf/satellite/PublicHoleAerialPhoto.tsx');
  const {planPublicHoleAerial}=visual.load('soulgolf/satellite/publicHoleAerial.ts');
  const path=[{latitude:28.93,longitude:-81.92},{latitude:28.932,longitude:-81.919},{latitude:28.934,longitude:-81.918}];
  const props={path,hole:4,width:238,height:510,fallback:'Published scorecard',waitForSatellite:false,
    attribution:'© OpenStreetMap contributors'};
  const render=()=>walk(visual.expand({type:PublicHoleAerialPhoto,props}));
  assert.ok(render().every(node=>node.type!=='Image'));
  visual.flushEffects();
  await new Promise(resolve=>setImmediate(resolve));
  let nodes=render();
  const image=nodes.find(node=>node.type==='Image');
  assert.ok(image);
  assert.equal(requests.length,1);
  assert.equal(requests[0].hostname,'imagery.nationalmap.gov');
  assert.match(requests[0].pathname,/\/identify$/);
  assert.ok(image.props.style.width>props.width&&image.props.style.height>props.height-45);
  const endpoint=new URL(image.props.source.uri);
  assert.match(endpoint.pathname,/USGSNAIPImagery\/ImageServer\/exportImage$/);
  const size=endpoint.searchParams.get('size').split(',').map(Number);
  assert.ok(Math.max(...size)>1000&&Math.max(...size)<=1280);
  image.props.onLoad();
  nodes=render();
  assert.equal(nodes.find(node=>node.props?.testID==='public-hole-aerial-photo').props.accessibilityElementsHidden,false);
  assert.match(copy(nodes),/USGS \/ USDA NAIP aerial · Approximate path · © OpenStreetMap contributors/);
  assert.equal(nodes.filter(node=>node.type==='polyline').length,2);
  props.path=[{latitude:51.50,longitude:-0.14},{latitude:51.502,longitude:-0.142}];
  assert.ok(render().every(node=>node.type!=='Image'));
  assert.equal(planPublicHoleAerial([path[0]],238,465),null);
  assert.equal(requests.length,1);
});

test('the hole list uses bounded satellite thumbnails and supplies uniform illustrations for uncovered holes',async()=>{
  const id='88888888-8888-4888-8888-888888888888';
  const course={key:'course:'+id,source:'course-api',name:'Fixture Club',city:'Stony Point',state:'NY'};
  const card={courseId:course.key,courseName:course.name,teeName:'White · male',
    holes:[1,2,3,4,5,6,7].map(number=>({number,par:3,yards:140}))};
  const requested=[];
  const bounds={minlat:28.92,minlon:-82.02,maxlat:28.94,maxlon:-81.99};
  const boundary={type:'way',id:700,tags:{leisure:'golf_course',name:'Fixture Club','addr:city':'Stony Point','addr:state':'NY'},
    bounds,geometry:[{lat:28.92,lon:-82.02},{lat:28.94,lon:-82.02},{lat:28.94,lon:-81.99},
      {lat:28.92,lon:-81.99},{lat:28.92,lon:-82.02}]};
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
    fetcher:async url=>{
      const target=new URL(url);
      if(target.pathname.endsWith('/courses/'+id))return Response.json({id,name:'Fixture Club'});
      if(target.hostname==='ovp.dresel.systems')return Response.json({elements:[boundary,{
        type:'way',id:702,tags:{golf:'hole',ref:'4'},
        geometry:[{lat:28.931,lon:-82.001},{lat:28.93,lon:-82.001}],
      }]});
      const number=Number(target.searchParams.get('hole'));
      requested.push(number);
      if(number===4)return Response.json({error:'not found'},{status:404});
      return Response.json({features:number===2?[]:[{
        id:'path-'+number,course_id:id,hole_number:number,feature_type:'hole_line',source:'osm',license:'odbl',
        geometry:{type:'LineString',coordinates:[[-82.001,28.931],[-82.001,28.93]]},
      }]});
    },
  });
  const {CourseHoleList}=visual.load('soulgolf/satellite/CourseHoleList.tsx');
  const props={course,map:null,localTee:card,onBack(){},onHole(){},onOverview(){}};
  const render=()=>walk(visual.expand({type:CourseHoleList,props}));
  let nodes;
  for(let tick=0;tick<10;tick++){
    nodes=render();
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.deepEqual(requested,[1,2,3,4,5]);
  assert.ok(nodes.some(node=>node.props?.testID==='opengolf-hole-diagram-1'));
  assert.ok(!nodes.some(node=>node.props?.testID==='decorative-hole-thumbnail-1'));
  assert.ok(!nodes.some(node=>node.type==='NativeGoogleMap'));
  assert.ok(!nodes.some(node=>node.props?.testID==='opengolf-hole-diagram-2'));
  assert.ok(nodes.some(node=>node.props?.testID==='opengolf-hole-diagram-4'),
    'a missing vendor hole can use an exact locally matched OSM course boundary');
  assert.ok(!nodes.some(node=>node.props?.testID==='opengolf-hole-diagram-6'));
  const illustrationFor=(tree,hole)=>tree.find(node=>node.props?.testID===`decorative-hole-thumbnail-${hole}`);
  const uncovered=illustrationFor(nodes,2),offscreen=illustrationFor(nodes,7);
  assert.equal(uncovered.props.accessibilityLabel,'Fixture Club · Hole 2 · Decorative hole illustration');
  assert.doesNotMatch(copy(walk(nodes.find(node=>node.props?.testID==='hole-row-2'))),/Illustration/);
  assert.equal(uncovered.props.style.width,offscreen.props.style.width);
  assert.equal(uncovered.props.style.height,offscreen.props.style.height);
  const shapes=art=>walk(art).filter(node=>node.type==='path').map(node=>node.props.d);
  assert.notDeepEqual(shapes(uncovered),shapes(offscreen));
  assert.deepEqual(shapes(uncovered),shapes(illustrationFor(render(),2)));
  assert.doesNotMatch(copy(nodes),/Approximate playing path/);
});

test('a course boundary recovers missing public hole paths and excludes adjacent or duplicate holes',()=>{
  const {osmHoleLayouts}=programVisualSource(390,844).load('soulgolf/satellite/osmHoleLayouts.ts');
  const course={name:'Boundary Fixture Golf Club',city:'Stony Point',state:'NY',holeCount:9,
    location:{latitude:41.225,longitude:-74.025}};
  const way=(id,tags,points)=>({id,type:'way',tags,geometry:points.map(([lat,lon])=>({lat,lon}))});
  const boundary=way(1,{leisure:'golf_course',name:course.name},
    [[41.22,-74.03],[41.22,-74.02],[41.23,-74.02],[41.23,-74.03],[41.22,-74.03]]);
  const correct=way(2,{golf:'hole',ref:'2'},[[41.224,-74.025],[41.222,-74.025]]);
  const neighbor=way(3,{golf:'hole',ref:'2'},[[41.224,-74.031],[41.222,-74.031]]);
  const duplicate=way(4,{golf:'hole',ref:'2'},[[41.224,-74.026],[41.222,-74.026]]);
  assert.equal(osmHoleLayouts(course,{elements:[boundary,correct,neighbor]}).get(2)?.sourceHash,'osm:way:2');
  assert.equal(osmHoleLayouts(course,{elements:[boundary,correct,duplicate]}).size,0);
  assert.equal(osmHoleLayouts({...course,name:'Other club'},{elements:[boundary,correct]}).size,0);
});


test('restored Favorites load the first three previews using the exact saved layout',async()=>{
  const calls=[];
  const pinehills={key:'legacy-pinehills',name:'Pinehills At Myrtlewood Golf Club',city:'Myrtle Beach',state:'SC',source:'course-api'};
  const forest={key:'legacy-forest',name:'Forest Course At Fiddlers Elbow Country Club',city:'Bedminster',state:'NJ',source:'course-api'};
  const wrongCity={...forest,key:'legacy-forest-other',city:'Newark'};
  const beyondViewport={...pinehills,key:'offscreen'};
  const supabase={
    auth:{getSession:async()=>({data:{session:{user:{id:memberId}}}})},
    functions:{invoke:async(endpoint,{body})=>{
      calls.push({endpoint,body});
      if(endpoint==='soulgolf-scorecard'){
        if(body.city==='Myrtle Beach')return {error:{context:{status:403}}};
        return {data:{scorecard:body.city==='Bedminster'?{provider:'GolfCourseAPI',id:'vvg9vsa7'}:null}};
      }
      if(body.action==='search')return {data:{courses:body.name==='Myrtlewood Golf Club'?[
        {id:10060,label:'Myrtlewood Golf Club (Palmetto Course)',city:'Myrtle Beach',state:'SC',zip:'29577'},
        {id:9950,label:'Myrtlewood Golf Club (Pinehills Course)',city:'Myrtle Beach',state:'SC',zip:'29577'},
      ]:[]}};
      assert.equal(body.action,'hole-map');
      assert.equal(body.courseId,9950);
      assert.equal(body.hole,1);
      return {data:{courseId:'golfbert-preview-9950',hole:1,tee,green,surfaces:[...shapes,
        {kind:'Fairway',points:[tee,{latitude:37.4501,longitude:-120.1797},green]}]}};
    }},
  };
  const visual=programVisualSource(390,844,undefined,{
    effects:true,timers:{setTimeout},supabaseBoundary:{supabase,supabaseProjectUrl:project},
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
    fetcher:async()=>new Response(JSON.stringify({elements:[]})),
  });
  const {CourseSelectionView}=visual.load('soulgolf/memberCourses/CourseSelectionView.tsx');
  const {readFavoriteCourseArtwork}=visual.load('soulgolf/memberCourses/favoriteCourseArtwork.ts');
  const {readFavoriteCourses,discoveryCourseForFavorite}=visual.load('soulgolf/memberCourses/favoriteCourses.ts');
  const props={
    state:{results:[],filters:{courseName:''}},actions:{},initialTab:'favorites',
    favorites:{courses:[],ready:false},loadFavoriteArtwork:(course,signal)=>readFavoriteCourseArtwork(course,memberId,()=>true,signal),
  };
  visual.expand({type:CourseSelectionView,props});
  visual.flushEffects();
  props.favorites={ready:true,courses:readFavoriteCourses(JSON.stringify([pinehills,forest,wrongCity,beyondViewport])).map(discoveryCourseForFavorite)};
  let nodes;
  for(let tick=0;tick<10;tick++){
    nodes=walk(visual.expand({type:CourseSelectionView,props}));
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Hole 1 map thumbnail · Golfbert'));
  const frames=nodes.filter(node=>node.props?.testID==='course-thumbnail-frame');
  assert.equal(frames.length,4);
  assert.ok(frames.every(frame=>JSON.stringify(frame.props.style)===JSON.stringify(frames[0].props.style)));
  for(const name of [forest.name,wrongCity.name,pinehills.name]){
    assert.ok(nodes.some(node=>node.props?.accessibilityLabel===name+' · Decorative course illustration'));
  }
  assert.ok(!nodes.some(node=>node.type==='Image'||node.type==='NativeGoogleMap'));
  assert.equal(calls.filter(({endpoint})=>endpoint==='soulgolf-scorecard').length,3);
  assert.equal(calls.filter(({body})=>body.action==='hole-map').length,1);
});

test('a saved directory course restores its exact nine numbered holes without OpenGolfAPI',async()=>{
  const key='course:1ee54fbb-55a5-4cf8-a8f4-3e4d9ec1751b';
  const course={key,name:'Hill Top At The Villages Executive Golf Trail',city:'The Villages',state:'FL',source:'course-api'};
  const way=(id,tags,points)=>({id,type:'way',tags,geometry:points.map(([lat,lon])=>({lat,lon}))});
  const boundary=way(1,{leisure:'golf_course',name:'Hilltop Golf Course (The Villages)','addr:city':'The Villages','addr:state':'FL'},
    [[28.94,-81.96],[28.94,-81.95],[28.95,-81.95],[28.95,-81.96],[28.94,-81.96]]);
  const holes=Array.from({length:9},(_,i)=>way(i+2,{golf:'hole',ref:String(i+1),par:i===3?'4':'3'},
    [[28.941+i*.0002,-81.956],[28.942+i*.0002,-81.954]]));
  const neighbor=way(11,{golf:'hole',ref:'1'},[[28.943,-81.961],[28.943,-81.962]]);
  const requests=[];
  const visual=programVisualSource(390,844,undefined,{effects:true,timers:{setTimeout,setInterval},
    fetcher:async url=>{
      const query=new URL(url).searchParams.get('data');
      assert.ok(query,'no OpenGolfAPI detail request is needed');
      requests.push(query);
      return new Response(JSON.stringify({elements:query.includes('leisure')?[{...boundary,
        bounds:{minlat:28.94,minlon:-81.96,maxlat:28.95,maxlon:-81.95}}]:[boundary,...holes,neighbor]}));
    },
  });
  const {readDirectoryOsmCourseLayout}=visual.load('soulgolf/satellite/osmHoleLayouts.ts');
  const layout=await readDirectoryOsmCourseLayout(course);
  assert.equal(layout.directoryKey,key);
  assert.deepEqual(layout.holeNumbers,[1,2,3,4,5,6,7,8,9]);
  assert.equal(layout.facts.get(4).par,4);
  assert.match(requests[0],/out tags bb/);
  assert.match(requests[0],/\["addr:state"="FL"\]/);
  assert.ok(requests[1].includes('(28.94,-81.96,28.95,-81.95)'));
  assert.equal(await readDirectoryOsmCourseLayout(course),layout,'course detail and Favorites share a cached public lookup');
  assert.equal(requests.length,2);
  assert.equal(await readDirectoryOsmCourseLayout({...course,city:'Other city'}),null,'wrong locality cannot attach the map');
  const {CourseExperience}=visual.load('soulgolf/satellite/CourseExperience.tsx');
  const props={course,layout,map:null,onBack(){}};
  const render=()=>walk(visual.expand({type:CourseExperience,props}));
  const rows=render().filter(node=>/^hole-row-/.test(node.props?.testID??''));
  assert.equal(rows.length,9);
  rows[1].props.onPress();
  const detail=render();
  assert.ok(detail.some(node=>node.props?.testID==='opengolf-hole-diagram-2'));
  assert.doesNotMatch(copy(detail),/This hole doesn’t have a map yet/);
});


test('course cards use stable decorative artwork and still open the exact selected course',()=>{
  const visual=programVisualSource(390,844,undefined,{nativeOverrides:{Keyboard:{dismiss(){}}}});
  const {CourseSelectionView}=visual.load('soulgolf/memberCourses/CourseSelectionView.tsx');
  const courses=[
    {key:'nearby-a',name:'Fixture Golf Club',city:'Montgomery',state:'NY',source:'course-api'},
    {key:'nearby-b',name:'Another Golf Club',city:'Lady Lake',state:'FL',source:'course-api'},
  ];
  const selected=[];
  const props={state:{results:courses,filters:{courseName:''}},actions:{preview:course=>selected.push(course)},initialTab:'near'};
  const render=()=>walk(visual.expand({type:CourseSelectionView,props}));
  const thumbnails=nodes=>nodes.filter(node=>node.props?.testID==='decorative-course-thumbnail');
  const outlines=nodes=>thumbnails(nodes).map(thumb=>walk(thumb).filter(node=>node.type==='path').map(node=>node.props.d));
  const nodes=render();
  assert.equal(thumbnails(nodes).length,courses.length);
  assert.ok(thumbnails(nodes).every(node=>node.props.accessibilityLabel.endsWith(' · Decorative course illustration')));
  assert.notDeepEqual(outlines(nodes)[0],outlines(nodes)[1]);
  assert.deepEqual(outlines(nodes),outlines(render()));
  assert.ok(!nodes.some(node=>node.type==='NativeGoogleMap'||node.type==='Image'));
  nodes.find(node=>node.props?.accessibilityLabel==='View course map: '+courses[1].name).props.onPress();
  assert.equal(selected[0],courses[1]);
});

test('the mapped hole shows the tee and a movable target before live GPS is enabled', async()=>{
  const course={key:'fixture-hole-preview',name:'Fixture Executive Course',city:'Lady Lake',state:'FL',source:'course-api'};
  const start={latitude:28.91,longitude:-81.98};
  const finish={latitude:28.912,longitude:-81.98};
  const layout={kind:'opengolf-osm',directoryKey:course.key,sourceHash:'fixture-route',
    sourceURL:'https://www.openstreetmap.org/',attribution:'© OpenStreetMap contributors',
    holeNumbers:[1],paths:new Map([[1,[start,finish]]])};
  const visual=programVisualSource(390,844,undefined,{
    effects:true,asyncStorage:{getItem:async()=>null},timers:{setTimeout:()=>0,setInterval:()=>0},
    nativeOverrides:{
      NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
      UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
    },
  });
  const {SatelliteCourseScreen}=visual.load('soulgolf/satellite/SatelliteCourseScreen.tsx');
  const props={course,layout,map:null,onBack(){},targetMemberScope:memberId,
    targetReadFix:async()=>{throw new Error('GPS should start only when enabled');}};
  const render=()=>walk(visual.expand({type:SatelliteCourseScreen,props}));
  for(let i=0;i<6;i++){
    render();
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
  }
  const map=render().find(node=>node.type==='NativeGoogleMap');
  assert.ok(map);
  map.props.onMapLoaded();
  const nodes=render();
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Approximate tee position'));
  const target=nodes.find(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition');
  assert.ok(target?.props.draggable);
  assert.ok(nodes.some(node=>node.props?.accessibilityLabel==='Use live GPS for mapped hole'));
  const selected={latitude:28.9113,longitude:-81.9798};
  target.props.onDragEnd({nativeEvent:{coordinate:selected}});
  const updated=render();
  assert.deepEqual(updated.find(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition').props.coordinate,selected);
  assert.ok(updated.some(node=>node.type==='NativeGooglePolyline'&&
    node.props.coordinates.some(point=>point.latitude===selected.latitude&&point.longitude===selected.longitude)));
  assert.ok(!updated.some(node=>node.props?.accessibilityLabel==='Your GPS position'));
});


test('active rounds keep estimated yardage on the left and the movable ball on each matched public-path hole',async()=>{
 const visual=programVisualSource(390,844,undefined,{
  effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
  nativeOverrides:{
   NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
   UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
  },
 });
 const pathFor=number=>[
  {latitude:28.913+number*.003,longitude:-81.98},
  {latitude:28.915+number*.003,longitude:-81.98},
 ];
 const paths=new Map([1,2,3].map(hole=>[hole,pathFor(hole)]));
 const layout={kind:'opengolf-osm',sourceHash:'round-path-fixture',
   attribution:'© OpenStreetMap contributors',holeNumbers:[1,2,3],paths};
 const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
 const props={courseId:'fixture-round-course',hole:1,par:3,yards:0,teeName:'White',holeLayout:layout,mapOnly:true,
  holeActions:[{label:'Previous hole',glyph:'‹',onPress(){}},{label:'Score',glyph:'Score',onPress(){}},{label:'Next hole',glyph:'›',onPress(){}}]};
 const render=()=>walk(visual.expand({type:ScorecardHoleAerial,props}));
 render();
 visual.flushEffects();
 await new Promise(resolve=>setImmediate(resolve));
 for(const hole of [1,2,3]){
  // Provider routing can number the same round hole differently.
  props.hole=hole+6;
  props.publicGeometryHole=hole;
  const nodes=render();
  const left=nodes.findIndex(node=>node.props?.testID==='hole-distance-panel');
  const center=nodes.findIndex(node=>node.type==='NativeGoogleMap');
  const right=nodes.findIndex(node=>node.props?.accessibilityLabel==='Next hole');
  assert.ok(left>=0&&center>left&&right>center);
  assert.match(copy(nodes),/Map est. · yd/);
  assert.doesNotMatch(copy(nodes),/yd from tee/);
  const tee=nodes.find(node=>node.props?.accessibilityLabel==='Approximate tee position');
  assert.deepEqual(tee?.props.coordinate,pathFor(hole)[0]);
  const marker=nodes.find(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition');
  assert.ok(marker?.props.draggable);
  const point={latitude:pathFor(hole)[0].latitude+.0005,longitude:-81.9796};
  marker.props.onDragEnd({nativeEvent:{coordinate:point}});
  const moved=render();
  assert.deepEqual(moved.find(node=>node.props?.accessibilityLabel==='Selected touch target; drag to reposition')?.props.coordinate,point);
  assert.ok(moved.some(node=>node.type==='NativeGooglePolyline'&&node.props.coordinates.some(p=>p.latitude===point.latitude&&p.longitude===point.longitude)));
  assert.ok(moved.some(node=>String(node.props?.accessibilityLabel).startsWith('Approximately ')));
 }
});

test('a course-bound path supplies consistently framed diagrams for later holes',async()=>{
 const visual=programVisualSource(390,844,undefined,{
  effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
  nativeOverrides:{
   NativeModules:{SoulGolfTransientModule:{satelliteConfiguration:async()=>({configured:true})}},
   UIManager:{hasViewManagerConfig:name=>name==='AIRGoogleMap'},
  },
 });
 const course={key:'fixture-nine',name:'Fixture Nine',city:'Lady Lake',state:'FL',source:'course-api'};
 const numbers=[1,2,3,4,5,6];
 const layout={kind:'opengolf-osm',directoryKey:course.key,sourceHash:'mapped-fixture',
   attribution:'© OpenStreetMap contributors',holeNumbers:numbers,
   paths:new Map(numbers.map(hole=>[hole,[{latitude:28.931+hole/1000,longitude:-82.001},
      {latitude:28.932+hole/1000,longitude:-82.001}]]))};
 const {CourseHoleList}=visual.load('soulgolf/satellite/CourseHoleList.tsx');
 const props={course,layout,map:null,onBack(){},onHole(){},onOverview(){}};
 const render=()=>walk(visual.expand({type:CourseHoleList,props}));
 render();
 visual.flushEffects();
 await new Promise(resolve=>setImmediate(resolve));
 let nodes=render();
 const thumbIDs=nodes=>nodes.filter(node=>/^opengolf-hole-diagram-/.test(node.props?.testID??'')).map(node=>node.props.testID);
 assert.deepEqual(thumbIDs(nodes),numbers.map(hole=>'opengolf-hole-diagram-'+hole));
 nodes.find(node=>node.type==='FlatList').props.onViewableItemsChanged({viewableItems:[4,5,6].map(item=>({item}))});
 nodes=render();
 assert.deepEqual(thumbIDs(nodes),numbers.map(hole=>'opengolf-hole-diagram-'+hole));
 assert.ok(!nodes.some(node=>node.type==='NativeGoogleMap'));
 assert.deepEqual(nodes.filter(node=>node.props?.testID==='hole-thumbnail-frame').map(node=>node.props.style.width),numbers.map(()=>54));
});

test('a saved named-layout round restores consecutive maps and sends matching Watch distances',async()=>{
 for(const [uuid,courseName,facility,layout,wrongLayout,selectedId,state,city,zip] of [
  ['46785fd7-b244-48dd-9e9b-6ee7f488b0a1','Pinehills At Myrtlewood Golf Club','Myrtlewood Golf Club','Pinehills','Palmetto',9950,'SC','Myrtle Beach','29577'],
  ['a8b991e3-43c0-4836-8fd0-6f606790043d','Harbor At Arrow Golf Club','Arrow Golf Club','Harbor','South',34218,'OR','Bend','97701'],
 ]){
  let rounds=[];
  const sent=[],calls=[];
  const native={
   readPhoneFieldRounds:async()=>({schemaVersion:'soulanova.phone-field-rounds.v1',memberScope:memberId,rounds}),
   writePhoneFieldRounds:async({rounds:next})=>{
    rounds=structuredClone(next);
    return {memberScope:memberId,saved:true,roundCount:rounds.length};
   },
   setManualGolfCard:async card=>{sent.push(structuredClone(card));return 'received';},
   completeManualGolfScore(){},
  };
  const visual=programVisualSource(390,844,undefined,{
   effects:true,timers:{setTimeout:()=>0,setInterval:()=>0},
   env:{EXPO_PUBLIC_SOULGOLF_PRODUCTION_ENABLED:'true',EXPO_PUBLIC_SUPABASE_URL:project},
   nativeOverrides:{NativeModules:{SoulWalkWatchConnectivityModule:native}},
   fetcher:async()=>Response.json({elements:[]}),
   supabaseBoundary:{supabaseProjectUrl:project,supabase:{
    auth:{getSession:async()=>({data:{session:{access_token:'test',user:{id:memberId}}}})},
    functions:{invoke:async(endpoint,{body})=>{
     if(endpoint==='soulgolf-open-golf'){
      if(body.path==='/api/v1/courses/'+uuid)return {data:{id:uuid,course_name:courseName,city,state,postal_code:zip}};
      return {data:{features:[]}};
     }
     if(endpoint!=='soulgolf-golfbert-preview')return {data:{}};
     calls.push(body);
     if(body.action==='search')return {data:{courses:[
      {id:selectedId+1,label:facility+' ('+wrongLayout+' Course)',city,state,zip},
      {id:selectedId,label:facility+' ('+layout+' Course)',city,state,zip},
     ]}};
     assert.equal(body.courseId,selectedId);
     if(body.action==='tees')return {data:{courseId:'golfbert-preview-'+selectedId,cards:[]}};
     assert.equal(body.action,'hole-map');
     const start={latitude:37.45+body.hole/100,longitude:-120.18};
     const end={latitude:start.latitude,longitude:-120.176};
     return {data:{tee:start,green:end,hole:body.hole,courseId:'golfbert-preview-'+selectedId,
      surfaces:[{kind:'Fairway',points:[start,{latitude:start.latitude+.0003,longitude:-120.177},end]},
       {kind:'Green',points:[end,{latitude:start.latitude+.0001,longitude:-120.1762},{latitude:start.latitude-.0001,longitude:-120.1762}]}]}};
    }},
   }},
  });
  const {newLocalCourseRound}=visual.load('soulgolf/fieldRound.ts');
  const {SoulGolfRoundOverview}=visual.load('soulgolf/SoulGolfRoundOverview.tsx');
  const round=newLocalCourseRound(memberId,{
   courseId:'course:'+uuid,courseName,teeName:'Blue · male',
   holes:Array.from({length:18},(_,index)=>({number:index+1,par:4,yards:[380,351,505][index%3]})),
  },18);
  round.holes[0].strokes=5;
  rounds=[round];
  const props={memberId,currentMember:()=>memberId,memberSessionCurrent:()=>true,requestedResumeRoundId:round.id};
  async function settle(){
   let nodes;
   for(let index=0;index<14;index++){
    nodes=walk(visual.expand({type:SoulGolfRoundOverview,props}));
    visual.flushEffects();
    await new Promise(resolve=>setImmediate(resolve));
   }
   return nodes;
  }
  let nodes=await settle();
  const extents=[];
  for(let number=1;number<=3;number++){
   assert.ok(nodes.some(node=>node.props?.testID==='golfbert-hole-diagram'));
   assert.match(copy(nodes),new RegExp('Hole\\s+'+number));
   assert.match(copy(nodes),new RegExp(round.holes[number-1].yards+' yd from tee'));
   const delivery=sent.findLast(card=>card.hole===number&&card.holeImage&&card.displayYardage);
   assert.equal(delivery?.roundId,round.id);
   assert.equal(delivery.yards,round.holes[number-1].yards);
   const image=JSON.parse(delivery.holeImage);
   assert.equal(image.hole,number);
   assert.equal(image.source,'golfbert');
   assert.ok(image.photo.pixelSize.some(value=>value>=600));
   assert.ok(delivery.displayYardage.greenYards>0);
   extents.push(image.photo.extent);
   if(number<3){
    await nodes.find(node=>node.props?.accessibilityLabel==='Next hole').props.onPress();
    nodes=await settle();
   }
  }
  assert.equal(new Set(extents.map(extent=>JSON.stringify(extent))).size,3);
  assert.equal(calls.filter(call=>call.action==='search').length,1);
  assert.equal(rounds[0].holes[0].strokes,5);
  assert.equal(rounds[0].currentHole,3);
 }
});

test('the Forest reviewed photo mirrors its planning ball and remaining yards to Watch',()=>{
 const visual=programVisualSource(390,844,undefined,{effects:true,timers:{setTimeout:()=>0,setInterval:()=>0}});
 const {ScorecardHoleAerial}=visual.load('soulgolf/satellite/ScorecardHoleAerial.tsx');
 const {findReviewedHoleThumbnails}=visual.load('soulgolf/satellite/reviewedHoleThumbnails.ts');
 const {manualWatchHoleImage}=visual.load('soulgolf/satellite/manualWatchHoleImage.ts');
 const forest=findReviewedHoleThumbnails({provider:'GolfCourseAPI',id:'vvg9vsa7'});
 const props={courseId:'forest-fixture',hole:1,par:4,yards:327,teeName:'White · male',
  reviewedImage:forest.images[1],reviewedTrack:forest.tracks[1],onWatchMap:map=>maps.push(map)};
 const maps=[];
 const render=()=>{
  const nodes=walk(visual.expand({type:ScorecardHoleAerial,props}));
  visual.flushEffects();
  return nodes;
 };
 render();
 let ball=render().find(node=>node.props?.testID==='hole-shot-track');
 assert.equal(ball.props.accessibilityValue.text,'≈164 yd left');
 assert.equal(maps.at(-1).yardage.greenYards,164);
 const first=JSON.parse(manualWatchHoleImage(1,undefined,forest,Date.now(),maps.at(-1)));
 assert.equal(first.source,'reviewed');
 assert.ok(first.target.every(value=>value>0&&value<1));
 ball.props.onAccessibilityAction({nativeEvent:{actionName:'increment'}});
 render();
 ball=render().find(node=>node.props?.testID==='hole-shot-track');
 assert.equal(ball.props.accessibilityValue.text,'≈147 yd left');
 assert.equal(maps.at(-1).yardage.greenYards,147);
 assert.notDeepEqual(maps.at(-1).reviewedTarget,first.target);
});

test('new saved rounds retain independent nine-hole route IDs without storing their geometry',()=>{
 const visual=programVisualSource(390,844);
 const {saveRoundMapReferences}=visual.load('soulgolf/satellite/savedRoundMaps.ts');
 const {pairMapForHole}=visual.load('soulgolf/satellite/golfbertPreview.ts');
 const {findReviewedHoleThumbnails}=visual.load('soulgolf/satellite/reviewedHoleThumbnails.ts');
 const reviewed=findReviewedHoleThumbnails({provider:'GolfCourseAPI',id:'vvg9vsa7'});
 const routes=[
  {id:45123,label:'West',teeOffset:0,holeOrder:[10,11,12,13,14,15,16,17,18],previews:{10:{tee,green}}},
  {id:45124,label:'North',teeOffset:9,holeOrder:[9,1,2,3,4,5,6,7,8],previews:{9:{tee,green}}},
 ];
 const saved=JSON.parse(JSON.stringify(saveRoundMapReferences('course:test','golfbert-preview-45121',routes)));
 assert.equal(saved.golfbertCourseId,'golfbert-preview-45121');
 assert.deepEqual([1,9,10,18].map(number=>pairMapForHole(saved.routes,number).hole),[10,18,9,8]);
 assert.ok(saved.routes.every(route=>!('previews' in route)));
 const photoSource=saveRoundMapReferences('course:test',undefined,undefined,reviewed);
 assert.equal(findReviewedHoleThumbnails(photoSource.reviewedScorecard),reviewed);
});

test('Watch hole imagery carries ordered, separately mapped green points only when the boundary is verified',()=>{
 const visual=programVisualSource(390,844);
 const {initialGolfbertWatchMap,manualWatchHoleImage}=visual.load('soulgolf/satellite/manualWatchHoleImage.ts');
 const tee={latitude:33.735,longitude:-78.87};
 const green={latitude:33.738,longitude:-78.87};
 const points=[
  {latitude:33.73785,longitude:-78.8701},{latitude:33.73785,longitude:-78.8699},
  {latitude:33.73815,longitude:-78.8699},{latitude:33.73815,longitude:-78.8701},
 ];
 const full={tee,green,teeName:'White',polygons:[{key:'Green1',points},{key:'Fairway2',points:[tee,green,points[0]]}]};
 const mapped=initialGolfbertWatchMap(full,365);
 for(let hole=1;hole<=18;hole++){
  const descriptor=JSON.parse(manualWatchHoleImage(hole,undefined,undefined,Date.now(),mapped));
  const targets=descriptor.greenTargets;
  assert.equal(descriptor.hole,hole);
  assert.equal(targets.reference.latitude,green.latitude);
  assert.ok(targets.front.latitude<targets.center.latitude&&targets.center.latitude<targets.back.latitude);
  assert.equal(targets.tee.latitude,tee.latitude);
  assert.deepEqual(descriptor.viewport,[112,172]);
 }
 const partial=initialGolfbertWatchMap({...full,polygons:full.polygons.slice(1)},365);
 const targets=JSON.parse(manualWatchHoleImage(1,undefined,undefined,Date.now(),partial)).greenTargets;
 assert.equal(targets.reference.latitude,green.latitude);
 assert.equal(targets.front,undefined);
 assert.equal(targets.center,undefined);
 assert.equal(targets.back,undefined);
});
