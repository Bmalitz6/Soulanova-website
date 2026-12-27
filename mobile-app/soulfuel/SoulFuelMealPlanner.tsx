import {useEffect, useMemo, useRef, useState} from 'react';
import {Ionicons} from '@expo/vector-icons';
import {Directory, File, Paths} from 'expo-file-system';
import {Keyboard, Share, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {supabase} from '../supabase';
import {
  buildWeek, formatGroceryItem, groceryList, macroFields, mealLabels, mealReplacements,
  refreshShoppingRows, replacePlannedMeal, resizeMealCounts, shoppingRows, shoppingText,
  type MacroField, type MealCounts, type MealKind, type MealPlan, type PlannerCard, type ShoppingRow,
} from './meal-plan-core.mjs';

const mealKinds = Object.keys(mealLabels) as MealKind[];
const initialCounts:MealCounts = {breakfast:7, lunch:7, dinner:7, snack:7, drink:0, 'alcoholic drink':0};
const goalLabels:Record<MacroField,string> = {caloriesKcal:'Calories', proteinG:'Protein (g)', carbohydratesG:'Carbs (g)', fatG:'Fat (g)'};
const goalsFromDiary = (goals:Record<string,number>) => ({
  caloriesKcal:String(goals.calories ?? ''), proteinG:String(goals.protein ?? ''),
  carbohydratesG:String(goals.carbs ?? ''), fatG:String(goals.fat ?? ''),
});
const number = new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
const describeMacros = ([kcal,protein,carbs,fat]:number[]) =>
  `${number.format(kcal)} kcal · ${number.format(protein)} g protein · ${number.format(carbs)} g carbs · ${number.format(fat)} g fat`;
const errorMessage = (error:unknown) => error instanceof Error ? error.message : 'Meal Planning is temporarily unavailable.';
const cleanItem = (item:string) => item.replace(/\s+/g,' ').trim();

async function request<T>(memberId:string, action:string, signal:AbortSignal, items?:string[]) {
  if (!supabase) throw Error('SoulFuel couldn’t reach your account.');
  const {data,error} = await supabase.auth.getSession();
  if (signal.aborted || error || data.session?.user.id !== memberId || data.session.user.is_anonymous) {
    throw Error('Sign in to use Meal Planning.');
  }
  const result = await supabase.functions.invoke<T>(`soulfuel-recipe-cards?action=${action}`,{
    method:items ? 'POST' : 'GET', body:items ? {items} : undefined, signal, timeout:16000,
    headers:{Authorization:`Bearer ${data.session.access_token}`},
  });
  if (result.error?.context?.status === 403) throw Error('Meal Planning is available with All Access.');
  if (result.error || !result.data) throw Error('SoulFuel couldn’t reach the recipe library. Try again shortly.');
  return result.data;
}

async function loadRecipes(memberId:string, signal:AbortSignal) {
  let starter:PlannerCard[] = [];
  const cards:PlannerCard[] = [];
  for (let offset=0; offset<=100000 && !signal.aborted; offset+=50) {
    const page = await request<{starter:PlannerCard[]; cards:PlannerCard[]; hasMore:boolean}>(memberId,`plan-library&offset=${offset}`,signal);
    if (!Array.isArray(page.cards) || !Array.isArray(page.starter) || typeof page.hasMore !== 'boolean') break;
    if (!offset) starter = page.starter;
    cards.push(...page.cards);
    if (!page.hasMore) return [...cards,...starter];
    if (page.cards.length !== 50) break;
  }
  throw Error('The recipe library did not finish loading.');
}

function memberShoppingDirectory(memberId:string) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(memberId)) throw Error('Sign in to open your shopping list.');
  return new Directory(Paths.document,'SoulFuel',memberId);
}

function readShoppingFile(memberId:string) {
  const dir = memberShoppingDirectory(memberId);
  const file = new File(dir,'Shopping list.txt'), pending = new File(dir,'Shopping list.pending');
  if (!file.exists) return {items:[],needsSync:false};
  const content = file.textSync();
  return {
    items:content.split(/\r?\n/).slice(2).map(line=>line.replace(/^• /,'').trim()).filter(Boolean),
    needsSync:pending.exists && pending.textSync()===content,
  };
}

function saveShoppingFile(memberId:string, items:string[]) {
  const dir = memberShoppingDirectory(memberId);
  dir.create({intermediates:true,idempotent:true});
  const file = new File(dir,'Shopping list.txt'), temporary = new File(dir,'Shopping list.tmp');
  const pending = new File(dir,'Shopping list.pending');
  const content = shoppingText(items);
  temporary.writeSync(content);
  pending.writeSync(content);
  temporary.moveSync(file,{overwrite:true});
  return ()=>{if (pending.exists && pending.textSync()===content) pending.delete();};
}

type Draft = {original:ShoppingRow[]; rows:ShoppingRow[]};
type Props = {memberId:string; savedGoals:Record<string,number>; onScrollToTop:()=>void};

export function SoulFuelMealPlanner({memberId,savedGoals,onScrollToTop}:Props) {
  const [view,setView] = useState<'plan' | 'shopping'>('plan');
  const [length,setLength] = useState(7);
  const [counts,setCounts] = useState(initialCounts);
  const [editedGoals,setEditedGoals] = useState<ReturnType<typeof goalsFromDiary> | null>(null);
  const goals = editedGoals ?? goalsFromDiary(savedGoals);
  const hasGoals = Boolean(goals.proteinG.trim() && goals.carbohydratesG.trim() && goals.fatG.trim());
  const mealCount = Object.values(counts).reduce((sum,count)=>sum+count,0);
  const [showGoals,setShowGoals] = useState(false);
  const [showPreferences,setShowPreferences] = useState(false);
  const [include,setInclude] = useState('');
  const [exclude,setExclude] = useState('');
  const [plan,setPlan] = useState<MealPlan | null>(null);
  const replacements = useMemo(()=>plan?.days.map((day,dayIndex)=>day.entries.map((_,slot)=>mealReplacements(plan,dayIndex,slot))) ?? [],[plan]);
  const [busy,setBusy] = useState(false);
  const [planStatus,setPlanStatus] = useState('');
  const [details,setDetails] = useState('');
  const [choosing,setChoosing] = useState('');
  const [recipeSearch,setRecipeSearch] = useState('');
  const [draft,setDraft] = useState<Draft>({original:[],rows:[]});
  const [newItem,setNewItem] = useState('');
  const [editingItem,setEditingItem] = useState('');
  const [shoppingStatus,setShoppingStatus] = useState('');
  const [saving,setSaving] = useState(false);
  const active = useRef<AbortController | null>(null);
  const listRevision = useRef(0);
  const nextItem = useRef(0);
  const recentSuggestions = useRef(new Map<string,Set<string>>());

  useEffect(()=>{
    const controller = new AbortController();
    active.current = controller;
    const revision = listRevision.current;
    function applySaved(items:string[], status:string) {
      if (controller.signal.aborted || revision !== listRevision.current || !items.length) return;
      setDraft({original:[],rows:items.map((text,index)=>({id:`saved:${index}`,text}))});
      setShoppingStatus(status);
    }
    void (async()=>{
      try {
        const {items,needsSync} = readShoppingFile(memberId);
        applySaved(items,'Saved in SoulFuel on this device.');
        if (needsSync) return;
      } catch { /* The account copy can still be opened. */ }
      try {
        const result = await request<{items:string[]}>(memberId,'shopping-list',controller.signal);
        if (Array.isArray(result.items) && result.items.every(item=>typeof item === 'string')) {
          applySaved(result.items,'Saved to your Soulanova account.');
        }
      } catch { /* A new list can still be edited and saved on this device. */ }
    })();
    return ()=>controller.abort();
  },[memberId]);

  function openView(next:'plan'|'shopping') {
    Keyboard.dismiss();
    setView(next);
    onScrollToTop();
  }

  function changeShopping() {
    listRevision.current++;
    setShoppingStatus('');
  }

  async function generate() {
    const controller = active.current;
    if (!controller || busy) return;
    if (!mealCount) {setPlanStatus('Choose at least one meal, snack, or drink.');return;}
    if (!hasGoals) {setPlanStatus('Enter your daily protein, carb, and fat goals.');return;}
    Keyboard.dismiss();
    const requested = Object.fromEntries(macroFields.map(field=>[field,Number(goals[field].replace(',','.'))])) as Record<MacroField,number>;
    if (!goals.caloriesKcal.trim()) requested.caloriesKcal = requested.proteinG*4 + requested.carbohydratesG*4 + requested.fatG*9;
    setBusy(true);
    setPlanStatus('Finding meals that fit your goals…');
    try {
      const cards = await loadRecipes(memberId,controller.signal);
      if (controller.signal.aborted) return;
      const next = buildWeek(cards,requested,{days:length,mealCounts:counts,include,exclude});
      const rows = shoppingRows(next.days);
      setPlan(next);
      setDetails('');
      setChoosing('');
      recentSuggestions.current.clear();
      changeShopping();
      setDraft({original:rows,rows});
      setNewItem('');
      setPlanStatus('');
    } catch (error) {
      if (!controller.signal.aborted) setPlanStatus(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function replace(day:number, slot:number, id:string) {
    if (!plan) return;
    try {
      const next = replacePlannedMeal(plan,day,slot,id);
      const rows = shoppingRows(next.days);
      setPlan(next);
      setChoosing('');
      changeShopping();
      setDraft(current=>({original:rows,rows:refreshShoppingRows(current.original,current.rows,rows)}));
      setPlanStatus('');
    } catch (error) {setPlanStatus(errorMessage(error));}
  }

  function suggest(day:number,slot:number,alternatives:ReturnType<typeof mealReplacements>) {
    if (!plan || !alternatives.length) return;
    const key = `${day}-${slot}`;
    const seen = recentSuggestions.current.get(key) ?? new Set<string>();
    seen.add(plan.days[day].entries[slot].recipe.id);
    const fresh = alternatives.find(option=>!seen.has(option.entry.recipe.id));
    if (!fresh) seen.clear();
    recentSuggestions.current.set(key,seen);
    replace(day,slot,(fresh ?? alternatives[0]).entry.recipe.id);
  }

  function addShoppingItem() {
    const text = cleanItem(newItem);
    if (!text) return;
    const id = `manual:${nextItem.current++}`;
    changeShopping();
    setDraft(current=>({...current,rows:[...current.rows,{id,text}]}));
    setNewItem('');
  }

  const items = draft.rows.map(row=>cleanItem(row.text)).filter(Boolean);

  async function saveList() {
    const controller = active.current;
    if (!controller || !items.length || saving) return;
    const revision = listRevision.current;
    Keyboard.dismiss();
    setSaving(true);
    let markSynced:(()=>void) | undefined;
    try {
      markSynced = saveShoppingFile(memberId,items);
      setShoppingStatus('Saved in SoulFuel. Syncing to your account…');
    } catch {setShoppingStatus('Saving to your Soulanova account…');}
    try {
      const result = await request<{saved:boolean}>(memberId,'shopping-list',controller.signal,items);
      if (!result.saved) throw Error('The account did not acknowledge the shopping list.');
      if (!controller.signal.aborted) {
        try {markSynced?.();} catch { /* Retain the local copy if the sync marker could not be removed. */ }
      }
      if (!controller.signal.aborted && revision === listRevision.current) {
        setShoppingStatus(markSynced ? 'Saved in SoulFuel and synced to your account.' : 'Saved to your Soulanova account.');
      }
    } catch {
      if (!controller.signal.aborted && revision === listRevision.current) {
        setShoppingStatus(markSynced ? 'Saved in SoulFuel on this device. Account sync is unavailable.' : 'Couldn’t save your list. Try again.');
      }
    } finally {
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  function shareList() {
    Keyboard.dismiss();
    void Share.share({message:shoppingText(items),title:'SoulFuel shopping list'}).catch(()=>setShoppingStatus('Couldn’t open sharing. Try again.'));
  }

  return <>
    <Text accessibilityRole="header" style={styles.heading}>Meal Planning</Text>
    <View style={styles.tabs}>
      <Action title="Plan" selected={view==='plan'} onPress={()=>openView('plan')}/>
      <Action title="Shopping list" selected={view==='shopping'} onPress={()=>openView('shopping')}/>
    </View>
    {view==='plan' ? <>
      <View style={styles.card}>
        <Text style={styles.label}>Days to plan</Text>
        <View style={styles.row}>
          {Array.from({length:7},(_,index)=>index+1).map(day=><Action key={day} title={String(day)} label={`${day} ${day===1?'day':'days'}`}
            selected={day===length} onPress={()=>{setCounts(resizeMealCounts(counts,length,day));setLength(day);}}/>)}
        </View>
        <Text style={styles.label}>How many of each?</Text>
        {mealKinds.map(kind=><View key={kind} style={styles.counter}>
          <Text style={styles.mealLabel}>{mealLabels[kind]}</Text>
          <Action title="−" label={`Decrease ${mealLabels[kind].toLowerCase()} count`} disabled={counts[kind]===0}
            onPress={()=>setCounts(value=>({...value,[kind]:Math.max(0,value[kind]-1)}))}/>
          <Text accessibilityLabel={`${mealLabels[kind]} count ${counts[kind]}`} style={styles.count}>{counts[kind]}</Text>
          <Action title="+" label={`Increase ${mealLabels[kind].toLowerCase()} count`} disabled={counts[kind]===length}
            onPress={()=>setCounts(value=>({...value,[kind]:Math.min(length,value[kind]+1)}))}/>
        </View>)}
        <Text style={styles.summary}>{mealCount} total over {length} {length===1?'day':'days'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:showGoals || !hasGoals}} style={styles.toggle}
          onPress={()=>setShowGoals(value=>!value)} disabled={!hasGoals}>
          <Text style={styles.label}>Daily macro goals</Text>
          {hasGoals&&<Ionicons name={showGoals?'chevron-up':'chevron-down'} size={17} color="#155347"/>}
        </TouchableOpacity>
        <Text style={styles.note}>{hasGoals && !showGoals && !editedGoals?'Using your saved SoulFuel goals.':'SoulFuel keeps planned portions within these limits.'}</Text>
        {(showGoals || !hasGoals)&&<View style={styles.goalFields}>
          {macroFields.map(field=><View key={field} style={styles.goalField}>
            <Text style={styles.note}>{goalLabels[field]}</Text>
            <TextInput accessibilityLabel={goalLabels[field]} style={styles.input} keyboardType="decimal-pad" value={goals[field]} maxLength={10}
              placeholder={field==='caloriesKcal'?'From macros':undefined} onChangeText={text=>{setShowGoals(true);setEditedGoals({...goals,[field]:text});}}/>
          </View>)}
        </View>}
        <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:showPreferences}} style={styles.toggle}
          onPress={()=>setShowPreferences(value=>!value)}>
          <Text style={styles.label}>Ingredient preferences</Text><Ionicons name={showPreferences?'chevron-up':'chevron-down'} size={17} color="#155347"/>
        </TouchableOpacity>
        {showPreferences&&<>
          <Text style={styles.note}>Include at least once</Text>
          <TextInput accessibilityLabel="Ingredients to include" value={include} onChangeText={setInclude} maxLength={240} style={styles.input} placeholder="Salmon, spinach"/>
          <Text style={styles.note}>Leave out of every meal</Text>
          <TextInput accessibilityLabel="Ingredients to leave out" value={exclude} onChangeText={setExclude} maxLength={400} style={styles.input} placeholder="Mushrooms, onions"/>
        </>}
        <Action title={busy?'Finding meals…':'Plan my meals'} primary disabled={busy} onPress={()=>void generate()}/>
        {!!planStatus&&<Text accessibilityLiveRegion="polite" style={styles.note}>{planStatus}</Text>}
      </View>
      {plan&&<>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.label}>Your meal plan</Text>
          <Text style={styles.note}>Daily limits {describeMacros(plan.requestedTargets)}. Nutrition is estimated.</Text>
          <Action title="View shopping list" onPress={()=>openView('shopping')}/>
        </View>
        {plan.days.map((day,dayIndex)=><View key={dayIndex} style={styles.card}>
          <Text accessibilityRole="header" style={styles.label}>Day {dayIndex+1}</Text>
          <Text style={styles.note}>{day.entries.length?describeMacros(day.totals):'No meals planned'}</Text>
          {day.entries.map((entry,entryIndex)=>{
            const id = `${dayIndex}-${entryIndex}`;
            const alternatives = replacements[dayIndex][entryIndex];
            return <View key={id} style={styles.meal}>
              <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:details===id}} style={styles.toggle}
                onPress={()=>setDetails(details===id?'':id)}>
                <View style={styles.flex}><Text style={styles.note}>{mealLabels[entry.recipe.category]}</Text><Text style={styles.mealLabel}>{entry.recipe.title}</Text></View>
                <Ionicons name={details===id?'chevron-up':'chevron-down'} size={17} color="#155347"/>
              </TouchableOpacity>
              <Text style={styles.note}>{number.format(entry.portion)} {entry.portion===1?'serving':'servings'} · {describeMacros(entry.macros)}</Text>
              {details===id&&<View style={styles.details}>
                {groceryList([{entries:[entry]}]).map((item,index)=><Text key={index} style={styles.body}>{formatGroceryItem(item)}</Text>)}
                {entry.recipe.steps.map((step,index)=><Text key={index} style={styles.body}>{index+1}. {step}</Text>)}
              </View>}
              {alternatives.length>0 ? <View style={styles.row}>
                <Action title="Pick another" disabled={busy} onPress={()=>suggest(dayIndex,entryIndex,alternatives)}/>
                <Action title={choosing===id?'Close choices':'Choose a recipe'} disabled={busy}
                  onPress={()=>{setChoosing(choosing===id?'':id);setRecipeSearch('');}}/>
              </View> : <Text style={styles.note}>This is the available pick within your goals and preferences.</Text>}
              {choosing===id&&alternatives.length>0&&<>
                <TextInput accessibilityLabel="Search eligible recipes" placeholder="Search eligible recipes" value={recipeSearch} onChangeText={setRecipeSearch} style={styles.input}/>
                {alternatives.filter(option=>option.entry.recipe.title.toLowerCase().includes(recipeSearch.trim().toLowerCase())).map(option=><TouchableOpacity
                  key={option.entry.recipe.id} accessibilityRole="button" style={styles.option} disabled={busy}
                  onPress={()=>replace(dayIndex,entryIndex,option.entry.recipe.id)}>
                  <Text style={styles.mealLabel}>{option.entry.recipe.title}</Text>
                  <Text style={styles.note}>{describeMacros(option.entry.macros)}</Text>
                </TouchableOpacity>)}
              </>}
            </View>;
          })}
        </View>)}
      </>}
    </> : <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.label}>Shopping list</Text>
      <View style={styles.row}>
        <Action title={saving?'Saving…':'Save in SoulFuel'} primary disabled={!items.length || saving} onPress={()=>void saveList()}/>
        <Action title="Text or share list" disabled={!items.length} onPress={shareList}/>
      </View>
      {!!shoppingStatus&&<Text accessibilityLiveRegion="polite" style={styles.note}>{shoppingStatus}</Text>}
      <View style={styles.counter}>
        <TextInput accessibilityLabel="New shopping item" placeholder="Add an item" value={newItem} maxLength={250} onChangeText={setNewItem}
          returnKeyType="done" onSubmitEditing={addShoppingItem} style={[styles.input,styles.flex]}/>
        <Action title="Add" disabled={!newItem.trim()} onPress={addShoppingItem}/>
      </View>
      <Text style={styles.note}>{draft.rows.length?'Tap an item to edit it.':'Plan your meals to fill the list, or add an item above.'}</Text>
      {draft.rows.map((row,index)=><View key={row.id} style={styles.counter}>
        {editingItem===row.id ? <TextInput accessibilityLabel={`Shopping item ${index+1}`} value={row.text} maxLength={250} style={[styles.input,styles.flex]}
          autoFocus returnKeyType="done" onBlur={()=>setEditingItem('')}
          onChangeText={text=>{changeShopping();setDraft(current=>({...current,rows:current.rows.map(item=>item.id===row.id?{...item,text}:item)}));}}/> :
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${row.text || 'item'}`} style={[styles.item,styles.flex]}
            onPress={()=>setEditingItem(row.id)}><Text style={styles.body}>{row.text || 'Empty item'}</Text></TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${row.text || 'item'}`} style={styles.iconButton}
          onPress={()=>{changeShopping();setDraft(current=>({...current,rows:current.rows.filter(item=>item.id!==row.id)}));}}>
          <Ionicons name="trash-outline" size={19} color="#155347"/>
        </TouchableOpacity>
      </View>)}
    </View>}
  </>;
}

function Action({title,label,onPress,selected,primary,disabled}: {
  title:string; label?:string; onPress:()=>void; selected?:boolean; primary?:boolean; disabled?:boolean;
}) {
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{selected,disabled}}
    disabled={disabled} onPress={onPress} style={[styles.action,(primary || selected)&&styles.actionActive,disabled&&styles.disabled]}>
    <Text style={[styles.actionText,(primary || selected)&&styles.actionTextActive]}>{title}</Text>
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  heading:{color:'#123D32',fontSize:26,fontWeight:'800',marginBottom:12},
  tabs:{flexDirection:'row',flexWrap:'wrap',gap:8,marginBottom:12},
  row:{flexDirection:'row',flexWrap:'wrap',gap:6,marginVertical:6},
  card:{backgroundColor:'#FFFFFF',borderColor:'#DCE8E1',borderWidth:1,borderRadius:16,padding:15,marginBottom:12,gap:8},
  label:{color:'#123D32',fontSize:17,fontWeight:'800'},
  mealLabel:{color:'#173238',fontSize:15,fontWeight:'700',flexShrink:1},
  count:{color:'#123D32',width:26,textAlign:'center',fontSize:16,fontWeight:'800'},
  counter:{minHeight:49,flexDirection:'row',gap:6,alignItems:'center',justifyContent:'space-between'},
  summary:{fontSize:14,fontWeight:'700',color:'#155347',paddingVertical:4},
  toggle:{minHeight:44,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'space-between'},
  note:{fontSize:13,lineHeight:19,color:'#4C6259'},
  body:{color:'#173238',fontSize:14,lineHeight:20},
  goalFields:{flexDirection:'row',flexWrap:'wrap',gap:10},
  goalField:{flexBasis:'46%',flexGrow:1,gap:4},
  input:{minHeight:44,borderWidth:1,borderColor:'#BFCFC4',borderRadius:10,paddingHorizontal:10,paddingVertical:8,fontSize:15,color:'#173238',backgroundColor:'#FCFDFB'},
  action:{minHeight:44,minWidth:44,borderRadius:10,paddingHorizontal:11,paddingVertical:7,justifyContent:'center',alignItems:'center',backgroundColor:'#EEF4EF'},
  actionActive:{backgroundColor:'#155347'},
  actionText:{fontSize:14,fontWeight:'700',textAlign:'center',color:'#123D32'},
  actionTextActive:{color:'#FFFFFF'},
  disabled:{opacity:.42},
  meal:{gap:6,borderTopWidth:1,borderTopColor:'#DCE8E1',marginTop:4,paddingTop:5},
  details:{backgroundColor:'#F6F8F3',borderRadius:10,padding:10,gap:6},
  option:{minHeight:44,paddingVertical:7,borderBottomWidth:1,borderBottomColor:'#DCE8E1'},
  iconButton:{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center'},
  item:{minHeight:44,justifyContent:'center',borderBottomWidth:1,borderBottomColor:'#DCE8E1',paddingVertical:7},
  flex:{flex:1,minWidth:0},
});
