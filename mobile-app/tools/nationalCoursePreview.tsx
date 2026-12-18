/** Simulator-only entry point for the read-only national course service. */
import React, {useMemo, useState} from 'react';
import {Alert, Pressable, SafeAreaView, Text, View} from 'react-native';
import {registerRootComponent} from 'expo';
import type {DiscoveryCourse} from '../soulgolf/canonical/src/domain/teeTimes/types';
import {createFlyoverVisits} from '../soulgolf/satellite/holeFlyover';
import {prepareNationalWatchImages} from '../soulgolf/satellite/manualWatchHoleImage';
import {ScorecardHoleAerial} from '../soulgolf/satellite/ScorecardHoleAerial';
import {useNationalCoursePack} from '../soulgolf/satellite/useNationalCoursePack';

const pilots = [
  {id:'a6ea8169-d56d-428c-9872-184fb1225f24', label:'Otterkill', name:'Otterkill Golf Country Club', city:'Campbell Hall', state:'NY', zip:'10916'},
  {id:'68767aec-5056-48a9-95a9-fae2fe735be4', label:'PineHills', name:'Pinehills At Myrtlewood Golf Club', city:'Myrtle Beach', state:'SC', zip:'29579'},
  {id:'ca872fc5-2a22-4d2b-b67a-b85657bc7aec', label:'Palmetto', name:'Palmetto At Myrtlewood Golf Club', city:'Myrtle Beach', state:'SC', zip:'29579'},
];

function NationalCoursePreview() {
  const [index, setIndex] = useState(2);
  const [hole, setHole] = useState(1);
  const [teeIndex, setTeeIndex] = useState(0);
  const pilot = pilots[index];
  const course = useMemo<DiscoveryCourse>(() => ({
    key:'course:'+pilot.id, name:pilot.name, city:pilot.city, state:pilot.state,
    zip:pilot.zip, source:'course-api', countryCode:'US',
  }), [pilot]);
  const national = useNationalCoursePack(course, true);
  const visits = useMemo(() => createFlyoverVisits(), []);
  const tees = national.pack?.scorecard?.tees ?? [];
  const tee = tees[teeIndex % Math.max(1, tees.length)];
  const row = tee?.holes[hole-1];
  const prepared = useMemo(() => national.layout
    ? prepareNationalWatchImages(national.layout, national.pack?.identity.physicalHoles ?? 18)
    : undefined, [national.layout, national.pack]);

  return <SafeAreaView style={{flex:1, backgroundColor:'#F8F5ED'}}>
    <View style={{flex:1, paddingHorizontal:8}}>
      <Text style={{fontSize:25, fontWeight:'700', color:'#123D32', marginTop:5}}>SoulGolf · V2 National Data</Text>
      <View style={{flexDirection:'row', gap:6, marginVertical:7}}>
        {pilots.map((item,i) => <Pressable key={item.id} accessibilityRole="button"
          accessibilityLabel={'Choose '+item.label}
          onPress={() => {setIndex(i); setHole(1); setTeeIndex(0);}}
          style={{flex:1, borderRadius:10, padding:9, backgroundColor:index===i?'#123D32':'#E8E2D4'}}>
          <Text style={{textAlign:'center', fontWeight:'700', color:index===i?'white':'#123D32'}}>{item.label}</Text>
        </Pressable>)}
      </View>
      {national.pending ? <Text style={{fontSize:16, color:'#123D32'}}>Reading the national course database…</Text>
        : national.pack && national.layout ? <>
          <View style={{gap:3, paddingBottom:5}}>
            <Text style={{fontSize:14, fontWeight:'700', color:'#123D32'}}>
              Local database · {national.layout.holeNumbers.length} holes · {prepared?.size??0} maps prepared for Watch
            </Text>
            {tee ? <Pressable accessibilityRole="button" accessibilityLabel="Change reviewed tee card" onPress={() => setTeeIndex(i=>i+1)}>
              <Text style={{fontSize:14, color:'#15695E', fontWeight:'600'}}>{tee.name} · {tee.group==='female'?'Women':'Men'} · {tee.totalYards} yd · Change tee</Text>
            </Pressable> : <Text style={{fontSize:13, color:'#645836'}}>
              {national.pack.scorecardStatus==='review-needed'?'Independent tee card needs review.':'Independent tee card pending.'} The member app uses its existing live scorecard lookup.
            </Text>}
          </View>
          <View style={{flex:1, minHeight:0}}>
            <ScorecardHoleAerial key={pilot.id+':'+hole} courseId={'course:'+pilot.id} courseName={pilot.name}
              hole={hole} par={row?.par??null} yards={row?.yards??0} strokeIndex={row?.handicap}
              teeName={tee?tee.name+' · '+tee.group:'Map preview'}
              scorecardCaption={!tee?'Map preview · calculated green targets':undefined}
              scorecardAttribution={tee?national.pack.scorecard?.attribution:undefined}
              holeLayout={national.layout} fitAvailableHeight flyoverVisits={visits} flyoverKey={pilot.id+':'+hole}
              holeActions={[
                {label:'Previous hole', glyph:'‹', disabled:hole<=1, onPress:()=>setHole(n=>Math.max(1,n-1))},
                {label:'Score preview', glyph:'Score', onPress:()=>Alert.alert('Course integration preview','The member scoring and Watch transfer use this same course package in V2.')},
                {label:'Next hole', glyph:'›', disabled:hole>=18, onPress:()=>setHole(n=>Math.min(18,n+1))},
              ]}/>
          </View>
        </> : <Text accessibilityRole="alert" style={{color:'#963122', fontSize:16}}>The local course preview service is unavailable.</Text>}
    </View>
  </SafeAreaView>;
}

registerRootComponent(NationalCoursePreview);
