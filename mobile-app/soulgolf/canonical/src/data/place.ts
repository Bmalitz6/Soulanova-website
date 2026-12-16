import {validCoordinate} from '../domain/golf';

const censusPlaces='https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer';
const states:Record<string,string>={
  '01':'AL','02':'AK','04':'AZ','05':'AR','06':'CA','08':'CO','09':'CT','10':'DE','11':'DC','12':'FL',
  '13':'GA','15':'HI','16':'ID','17':'IL','18':'IN','19':'IA','20':'KS','21':'KY','22':'LA','23':'ME',
  '24':'MD','25':'MA','26':'MI','27':'MN','28':'MS','29':'MO','30':'MT','31':'NE','32':'NV','33':'NH',
  '34':'NJ','35':'NM','36':'NY','37':'NC','38':'ND','39':'OH','40':'OK','41':'OR','42':'PA','44':'RI',
  '45':'SC','46':'SD','47':'TN','48':'TX','49':'UT','50':'VT','51':'VA','53':'WA','54':'WV','55':'WI','56':'WY',
};
type CensusPlace={BASENAME?:string;STATE?:string;CENTLAT?:string;CENTLON?:string;GEOID?:string};

export async function locateUSCity(city:string,state:string|undefined,fetcher:typeof fetch,signal?:AbortSignal){
  const name=city.trim().toUpperCase();
  if(!/^[\p{L}\p{N}][\p{L}\p{N} .’'-]{0,79}$/u.test(name))throw Error('Enter a city name or a ZIP code.');
  const fips=state&&Object.keys(states).find(code=>states[code]===state);
  const where=`UPPER(BASENAME) = '${name.replace(/'/g,"''")}'`+(fips?` AND STATE = '${fips}'`:'');
  const params=new URLSearchParams({
    where,outFields:'BASENAME,STATE,CENTLAT,CENTLON,GEOID',returnGeometry:'false',resultRecordCount:'80',f:'json',
  });
  const controller=new AbortController(),abort=()=>controller.abort();
  if(signal?.aborted)throw Error('City search cancelled.');
  signal?.addEventListener('abort',abort);
  const timeout=setTimeout(abort,6500);
  try{
    // Census layers 4 and 5 cover incorporated and census-designated places.
    const matches=(await Promise.all([4,5].map(async layer=>{
      const response=await fetcher(`${censusPlaces}/${layer}/query?${params}`,{
        signal:controller.signal,headers:{Accept:'application/json'},
      });
      if(!response.ok)throw Error('City lookup is unavailable. Try a ZIP code.');
      const result=await response.json();
      if(!Array.isArray(result.features)||result.exceededTransferLimit)throw Error('City lookup could not be verified. Try a ZIP code.');
      return result.features as {attributes?:CensusPlace}[];
    }))).flat().flatMap(({attributes:place})=>{
      if(place?.BASENAME?.trim().toUpperCase()!==name||!place.STATE||!place.GEOID||!place.CENTLAT||!place.CENTLON)return [];
      const stateCode=states[place.STATE],location={latitude:Number(place.CENTLAT),longitude:Number(place.CENTLON)};
      return stateCode&&(!state||state===stateCode)&&validCoordinate(location)?[{id:place.GEOID,state:stateCode,location}]:[];
    });
    if(controller.signal.aborted)throw Error('City lookup timed out. Try a ZIP code.');
    const unique=[...new Map(matches.map(match=>[match.id,match])).values()];
    if(unique.length>1)throw Error(state?'Several locations match this city. Enter a ZIP code.':'Several cities share this name. Add a state or ZIP code.');
    if(!unique.length)throw Error('This city could not be verified. Check the spelling or enter a ZIP code.');
    return unique[0];
  }finally{
    clearTimeout(timeout);
    signal?.removeEventListener('abort',abort);
  }
}
