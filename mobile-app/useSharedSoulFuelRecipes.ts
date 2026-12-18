import {useCallback,useEffect,useState} from 'react';
import {supabase} from './supabase';
import {sharedSoulFuelRecipe} from './sharedSoulFuelRecipes';
import type {SoulFuelRecipe} from './soulFuelRecipes';

type State={memberId:string|null;recipes:SoulFuelRecipe[];status:'idle'|'loading'|'ready'|'unavailable'};
export function useSharedSoulFuelRecipes(memberId:string|null,active:boolean){
  const [state,setState]=useState<State>({memberId:null,recipes:[],status:'idle'});
  const [revision,setRevision]=useState(0);
  const refresh=useCallback(()=>setRevision(value=>value+1),[]);
  useEffect(()=>{
    if(!memberId||!active)return;
    const controller=new AbortController();let current=true;
    async function load(){
      if(!supabase)throw Error('Shared library unavailable');
      const {data,error}=await supabase.auth.getSession();
      if(!current)return;
      if(error||data.session?.user.id!==memberId)throw Error('Shared library unavailable');
      setState(previous=>({memberId,recipes:previous.memberId===memberId?previous.recipes:[],status:'loading'}));
      const recipes=new Map<string,SoulFuelRecipe>();
      for(let offset=0;current;offset+=25){
        const result=await supabase.functions.invoke(`soulfuel-recipe-cards?action=published&offset=${offset}`,{method:'GET',signal:controller.signal,timeout:20000});
        if(result.error||!Array.isArray(result.data?.cards)||typeof result.data?.hasMore!=='boolean')throw Error('Shared library unavailable');
        for(const value of result.data.cards){const card=sharedSoulFuelRecipe(value);if(card)recipes.set(card.id,card);}
        if(!result.data.hasMore)break;
        if(result.data.cards.length!==25||offset>=100000)throw Error('Shared library unavailable');
      }
      if(current)setState({memberId,recipes:[...recipes.values()],status:'ready'});
    }
    void load().catch(()=>{if(current)setState({memberId,recipes:[],status:'unavailable'});});
    return()=>{current=false;controller.abort();};
  },[memberId,active,revision]);
  return {...(state.memberId===memberId?state:{memberId,recipes:[],status:memberId&&active?'loading' as const:'idle' as const}),refresh};
}
