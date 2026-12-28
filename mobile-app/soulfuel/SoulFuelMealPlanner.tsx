import {useEffect, useMemo, useRef, useState, type ComponentProps} from 'react';
import {Ionicons} from '@expo/vector-icons';
import {Directory, File, Paths} from 'expo-file-system';
import {Keyboard, Platform, Share, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions, type StyleProp, type ViewStyle} from 'react-native';
import {supabase} from '../supabase';
import {
  buildWeek, formatGroceryItem, groceryList, macroFields, mealLabels, mealReplacements,
  refreshShoppingRows, replacePlannedMeal, resizeMealCounts, shoppingRows, shoppingText,
  type MacroField, type MealCounts, type MealKind, type MealPlan, type PlannerCard, type ShoppingRow,
} from './meal-plan-core.mjs';

const mealKinds = Object.keys(mealLabels) as MealKind[];
const initialCounts:MealCounts = {breakfast:7, lunch:7, dinner:7, snack:7, drink:0, 'alcoholic drink':0};
const goalLabels:Record<MacroField,string> = {caloriesKcal:'Calories', proteinG:'Protein (g)', carbohydratesG:'Carbs (g)', fatG:'Fat (g)'};
const plannerTabs = [
  {id:'plan',title:'Meal plan',icon:'calendar-outline'},
  {id:'shopping',title:'Shopping list',icon:'basket-outline'},
] as const;
const macroLabels = ['Calories','Protein','Carbs','Fat'];
const forest = '#123D32';
const muted = '#52685D';
const goalsFromDiary = (goals:Record<string,number>) => ({
  caloriesKcal:String(goals.calories ?? ''), proteinG:String(goals.protein ?? ''),
  carbohydratesG:String(goals.carbs ?? ''), fatG:String(goals.fat ?? ''),
});
const number = new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
const displayTotal = new Intl.NumberFormat(undefined,{maximumFractionDigits:0});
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
  const {width,fontScale} = useWindowDimensions();
  const wideMacroTiles = width<360 || fontScale>1.25;
  const [view,setView] = useState<'plan' | 'shopping'>('plan');
  const [editPlan,setEditPlan] = useState(false);
  const [dayNumber,setDayNumber] = useState(1);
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
  const dayIndex = dayNumber-1;
  const day = plan?.days[dayIndex];
  const replacements = useMemo(()=>day && plan ? day.entries.map((_,slot)=>mealReplacements(plan,dayIndex,slot)) : [],[plan,day,dayIndex]);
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

  function selectDay(next:number) {
    Keyboard.dismiss();
    setDayNumber(next);
    setDetails('');
    setChoosing('');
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
    setPlanStatus('');
    try {
      const cards = await loadRecipes(memberId,controller.signal);
      if (controller.signal.aborted) return;
      const next = buildWeek(cards,requested,{days:length,mealCounts:counts,include,exclude});
      const rows = shoppingRows(next.days);
      setPlan(next);
      setEditPlan(false);
      selectDay(1);
      recentSuggestions.current.clear();
      changeShopping();
      setDraft({original:rows,rows});
      setNewItem('');
      setPlanStatus('');
      onScrollToTop();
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

  const showSetup = !plan || editPlan;
  return <View style={styles.planner}>
    <Text accessibilityRole="header" style={styles.heading}>Meal Planning</Text>
    <View accessibilityRole="tablist" style={styles.tabs}>
      {plannerTabs.map(tab=><Action key={tab.id} title={tab.title} icon={tab.icon} role="tab" selected={view===tab.id}
        style={styles.tab} onPress={()=>openView(tab.id)}/>)}
    </View>
    {view==='plan' && showSetup && <>
      <View style={styles.card}>
        <View style={styles.split}>
          <Text accessibilityRole="header" style={styles.label}>Days to plan</Text>
          {plan&&<Action title="Back to plan" disabled={busy} onPress={()=>{setEditPlan(false);onScrollToTop();}}/>}
        </View>
        <DayPicker days={7} value={length} setup disabled={busy} onSelect={next=>{
          setCounts(current=>resizeMealCounts(current,length,next));
          setLength(next);
        }}/>
        <View style={styles.sectionBreak}>
          <View style={styles.split}>
            <Text accessibilityRole="header" style={styles.label}>Meals and drinks</Text>
            <Text style={styles.summary}>{mealCount} selected</Text>
          </View>
          <View style={styles.counterGrid}>
            {mealKinds.map(kind=><View key={kind} style={styles.countTile}>
              <Text style={styles.countTitle}>{mealLabels[kind]}</Text>
              <View style={styles.stepper}>
                <Action title="−" label={`Decrease ${mealLabels[kind].toLowerCase()} count`} disabled={busy || counts[kind]===0}
                  style={styles.stepperButton} onPress={()=>setCounts(value=>({...value,[kind]:Math.max(0,value[kind]-1)}))}/>
                <Text accessibilityLabel={`${mealLabels[kind]} count ${counts[kind]}`} style={styles.count}>{counts[kind]}</Text>
                <Action title="+" label={`Increase ${mealLabels[kind].toLowerCase()} count`} disabled={busy || counts[kind]===length}
                  style={styles.stepperButton} onPress={()=>setCounts(value=>({...value,[kind]:Math.min(length,value[kind]+1)}))}/>
              </View>
            </View>)}
          </View>
        </View>
      </View>
      <View style={[styles.card,styles.settingsCard]}>
        <Setting title="Daily macro goals" icon="speedometer-outline" expanded={showGoals || !hasGoals}
          summary={hasGoals ? (editedGoals?'Custom goals':'Saved SoulFuel goals') : undefined}
          disabled={!hasGoals} onPress={()=>setShowGoals(value=>!value)}/>
        {(showGoals || !hasGoals)&&<View style={styles.goalFields}>
          {macroFields.map(field=><View key={field} style={styles.goalField}>
            <Text style={styles.note}>{goalLabels[field]}</Text>
            <TextInput accessibilityLabel={goalLabels[field]} style={styles.input} keyboardType="decimal-pad" value={goals[field]} maxLength={10}
              placeholder={field==='caloriesKcal'?'From macros':undefined} onChangeText={text=>{setShowGoals(true);setEditedGoals({...goals,[field]:text});}}/>
          </View>)}
        </View>}
        <View style={styles.settingsDivider}/>
        <Setting title="Ingredient preferences" icon="options-outline" expanded={showPreferences}
          summary={include.trim() || exclude.trim() ? 'Preferences added' : undefined}
          onPress={()=>setShowPreferences(value=>!value)}/>
        {showPreferences&&<View style={styles.preferences}>
          <Text style={styles.note}>Include at least once</Text>
          <TextInput accessibilityLabel="Ingredients to include" value={include} onChangeText={setInclude} maxLength={240} style={styles.input} placeholder="Salmon, spinach"/>
          <Text style={styles.note}>Leave out of every meal</Text>
          <TextInput accessibilityLabel="Ingredients to leave out" value={exclude} onChangeText={setExclude} maxLength={400} style={styles.input} placeholder="Mushrooms, onions"/>
        </View>}
      </View>
      {!!planStatus&&<Text accessibilityRole="alert" style={styles.status}>{planStatus}</Text>}
      <Action title={busy?'Finding meals…':'Plan my meals'} icon="arrow-forward-outline" primary disabled={busy} style={styles.primaryButton} onPress={()=>void generate()}/>
    </>}
    {view==='plan' && !showSetup && plan && day && <>
      <View style={styles.weekCard}>
        <View style={styles.split}>
          <View style={styles.flex}>
            <Text accessibilityRole="header" style={styles.weekTitle}>Your meal plan</Text>
            <Text style={styles.weekSummary}>{plan.days.length} {plan.days.length===1?'day':'days'} · {Object.values(plan.mealCounts).reduce((sum,count)=>sum+count,0)} planned</Text>
          </View>
          <Action title="Edit plan" onPress={()=>{setEditPlan(true);setPlanStatus('');onScrollToTop();}}/>
        </View>
        {plan.days.length>1&&<DayPicker days={plan.days.length} value={dayNumber} onSelect={selectDay}/>}
      </View>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.label}>Day {dayNumber}</Text>
        {day.entries.length ? <>
          <View style={styles.macroStrip}>
            {day.totals.map((value,index)=><View key={macroLabels[index]} style={[styles.macro,wideMacroTiles&&styles.wideMacro]}>
              <Text style={styles.macroValue}>{displayTotal.format(value)}{index>0?' g':''}</Text>
              <Text style={styles.macroLabel}>{macroLabels[index]}</Text>
            </View>)}
          </View>
          <Text style={styles.note}>Daily limits · {describeMacros(plan.requestedTargets)}</Text>
        </> : <Text style={styles.note}>No meals planned for this day.</Text>}
      </View>
      {!!planStatus&&<Text accessibilityRole="alert" style={styles.status}>{planStatus}</Text>}
      {day.entries.map((entry,entryIndex)=>{
            const id = `${dayIndex}-${entryIndex}`;
            const alternatives = replacements[entryIndex];
            return <View key={id} style={styles.card}>
              <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:details===id}} style={styles.toggle}
                onPress={()=>setDetails(details===id?'':id)}>
                <View style={styles.flex}>
                  <Text style={styles.category}>{mealLabels[entry.recipe.category]}</Text>
                  <Text style={styles.recipeTitle}>{entry.recipe.title}</Text>
                </View>
                <Ionicons name={details===id?'chevron-up':'chevron-down'} size={18} color={forest}/>
              </TouchableOpacity>
              <Text style={styles.note}>{number.format(entry.portion)} {entry.portion===1?'serving':'servings'} · {number.format(entry.macros[0])} kcal</Text>
              {details===id&&<View style={styles.details}>
                <Text style={styles.note}>{describeMacros(entry.macros)}</Text>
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
    </>}
    {view==='shopping' && <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.label}>{items.length} {items.length===1?'item':'items'}</Text>
      {!!draft.original.length&&<Text style={styles.note}>Buying quantities use common package sizes. Tap any item to adjust it for your store.</Text>}
      <View style={styles.row}>
        <Action title={saving?'Saving…':'Save list'} icon="bookmark-outline" primary disabled={!items.length || saving} onPress={()=>void saveList()}/>
        <Action title="Share list" icon="share-outline" disabled={!items.length} onPress={shareList}/>
      </View>
      {!!shoppingStatus&&<Text accessibilityLiveRegion="polite" style={styles.note}>{shoppingStatus}</Text>}
      <View style={styles.counter}>
        <TextInput accessibilityLabel="New shopping item" placeholder="Add an item" value={newItem} maxLength={250} onChangeText={setNewItem}
          returnKeyType="done" onSubmitEditing={addShoppingItem} style={[styles.input,styles.flex]}/>
        <Action title="Add" disabled={!newItem.trim()} onPress={addShoppingItem}/>
      </View>
      {!draft.rows.length&&<Text style={styles.note}>Plan your meals to fill the list, or add an item above.</Text>}
      {draft.rows.map((row,index)=><View key={row.id} style={styles.counter}>
        {editingItem===row.id ? <TextInput accessibilityLabel={`Shopping item ${index+1}`} value={row.text} maxLength={250} style={[styles.input,styles.flex]}
          autoFocus returnKeyType="done" onBlur={()=>setEditingItem('')}
          onChangeText={text=>{changeShopping();setDraft(current=>({...current,rows:current.rows.map(item=>item.id===row.id?{...item,text}:item)}));}}/> :
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${row.text || 'item'}`} style={[styles.item,styles.flex]}
            onPress={()=>setEditingItem(row.id)}>
            <Text style={[styles.body,styles.flex]}>{row.text || 'Empty item'}</Text><Ionicons name="create-outline" size={18} color={muted}/>
          </TouchableOpacity>}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${row.text || 'item'}`} style={styles.iconButton}
          onPress={()=>{changeShopping();setDraft(current=>({...current,rows:current.rows.filter(item=>item.id!==row.id)}));}}>
          <Ionicons name="trash-outline" size={19} color="#155347"/>
        </TouchableOpacity>
      </View>)}
    </View>}
  </View>;
}

type IconName = ComponentProps<typeof Ionicons>['name'];

function DayPicker({days,value,setup,disabled,onSelect}: {
  days:number; value:number; setup?:boolean; disabled?:boolean; onSelect:(value:number)=>void;
}) {
  const {width} = useWindowDimensions();
  const wrap = width<370 && days>4;
  return <View style={styles.dayPicker}>
    {Array.from({length:days},(_,index)=>index+1).map(day=><Action key={day} title={String(day)}
      label={setup?`Plan ${day} ${day===1?'day':'days'}`:`Day ${day}`} selected={day===value} disabled={disabled}
      style={[styles.dayButton,wrap&&styles.wrappedDay]} onPress={()=>onSelect(day)}/>)}
  </View>;
}

function Setting({title,icon,summary,expanded,disabled,onPress}: {
  title:string; icon:IconName; summary?:string; expanded:boolean; disabled?:boolean; onPress:()=>void;
}) {
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded,disabled}} onPress={onPress} disabled={disabled} style={styles.setting}>
    <Ionicons name={icon} size={20} color={forest}/>
    <View style={styles.flex}>
      <Text style={styles.settingTitle}>{title}</Text>
      {!expanded && !!summary&&<Text style={styles.note}>{summary}</Text>}
    </View>
    {!disabled&&<Ionicons name={expanded?'chevron-up':'chevron-down'} size={17} color={muted}/>}
  </TouchableOpacity>;
}

function Action({title,label,icon,role='button',onPress,selected,primary,disabled,style}: {
  title:string; label?:string; icon?:IconName; role?:'button'|'tab'; onPress:()=>void; selected?:boolean;
  primary?:boolean; disabled?:boolean; style?:StyleProp<ViewStyle>;
}) {
  const active = primary || selected;
  return <TouchableOpacity accessibilityRole={role} accessibilityLabel={label ?? title} accessibilityState={{selected,disabled}}
    disabled={disabled} onPress={onPress} style={[styles.action,style,active&&styles.actionActive,disabled&&styles.disabled]}>
    {!!icon&&<Ionicons name={icon} size={17} color={active?'#FFFDF6':forest}/>}
    <Text style={[styles.actionText,active&&styles.actionTextActive]}>{title}</Text>
  </TouchableOpacity>;
}

const styles = StyleSheet.create({
  planner:{gap:12},
  heading:{color:forest,fontFamily:Platform.OS==='ios'?'Georgia':'serif',fontSize:31,fontWeight:'700',letterSpacing:-.45},
  tabs:{flexDirection:'row',backgroundColor:'#EBEEE6',borderRadius:14,padding:4,gap:4},
  tab:{flex:1,backgroundColor:'transparent'},
  row:{flexDirection:'row',flexWrap:'wrap',gap:8},
  card:{backgroundColor:'#FFFDF8',borderColor:'#DFE5DD',borderWidth:1,borderRadius:18,padding:14,gap:10},
  label:{color:forest,fontSize:17,fontWeight:'800',flexShrink:1},
  mealLabel:{color:'#233A33',fontSize:15,fontWeight:'700',flexShrink:1},
  split:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  dayPicker:{flexDirection:'row',flexWrap:'wrap',gap:2,marginHorizontal:-7},
  dayButton:{flexGrow:1,paddingHorizontal:4},
  wrappedDay:{flexBasis:'24%'},
  sectionBreak:{gap:9,borderTopWidth:1,borderTopColor:'#E5E9E1',paddingTop:10},
  counterGrid:{flexDirection:'row',flexWrap:'wrap',gap:6},
  countTile:{flexBasis:'47%',flexGrow:1,minWidth:122,backgroundColor:'#F1F4EC',borderRadius:12,paddingHorizontal:7,paddingTop:7},
  countTitle:{color:forest,fontSize:13,fontWeight:'700',textAlign:'center'},
  stepper:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  stepperButton:{paddingHorizontal:4,backgroundColor:'transparent'},
  count:{color:forest,minWidth:20,flexShrink:1,textAlign:'center',fontSize:17,fontWeight:'800',fontVariant:['tabular-nums']},
  counter:{minHeight:46,flexDirection:'row',gap:7,alignItems:'center',justifyContent:'space-between'},
  summary:{fontSize:13,fontWeight:'600',color:muted,flexShrink:1},
  settingsCard:{gap:4,paddingVertical:4},
  settingsDivider:{height:StyleSheet.hairlineWidth,backgroundColor:'#DFE5DD'},
  setting:{minHeight:48,flexDirection:'row',alignItems:'center',gap:10,paddingVertical:5},
  settingTitle:{color:forest,fontSize:15,fontWeight:'700'},
  preferences:{gap:6,paddingBottom:8},
  toggle:{minHeight:44,flexDirection:'row',gap:8,alignItems:'center',justifyContent:'space-between'},
  note:{fontSize:13,lineHeight:19,color:muted},
  body:{color:'#233A33',fontSize:15,lineHeight:21},
  goalFields:{flexDirection:'row',flexWrap:'wrap',gap:10},
  goalField:{flexBasis:'46%',flexGrow:1,minWidth:100,gap:4,paddingBottom:4},
  input:{minHeight:44,borderWidth:1,borderColor:'#BECDBF',borderRadius:10,paddingHorizontal:10,paddingVertical:8,fontSize:15,color:'#233A33',backgroundColor:'#FFFFFF'},
  action:{minHeight:44,minWidth:44,borderRadius:10,paddingHorizontal:11,paddingVertical:7,flexDirection:'row',gap:6,justifyContent:'center',alignItems:'center',backgroundColor:'#EBF0E8'},
  actionActive:{backgroundColor:forest},
  actionText:{fontSize:14,fontWeight:'700',textAlign:'center',color:forest,flexShrink:1},
  actionTextActive:{color:'#FFFDF6'},
  primaryButton:{minHeight:50,borderRadius:13},
  disabled:{opacity:.42},
  status:{fontSize:14,lineHeight:21,color:'#8D3429'},
  weekCard:{backgroundColor:'#E8EFE5',borderColor:'#D2DFC8',borderWidth:1,borderRadius:18,padding:14,gap:10},
  weekTitle:{color:forest,fontSize:21,fontWeight:'800'},
  weekSummary:{color:muted,fontSize:13,marginTop:3},
  macroStrip:{flexDirection:'row',flexWrap:'wrap',gap:6},
  macro:{flexBasis:'21%',flexGrow:1,minWidth:62,backgroundColor:'#EEF2EA',borderRadius:10,padding:7,gap:2},
  wideMacro:{flexBasis:'45%'},
  macroValue:{color:forest,fontSize:15,fontWeight:'800',fontVariant:['tabular-nums']},
  macroLabel:{color:muted,fontSize:12},
  category:{color:'#725C32',fontSize:13,fontWeight:'700',marginBottom:2},
  recipeTitle:{color:forest,fontSize:18,fontWeight:'700'},
  details:{backgroundColor:'#F1F4EC',borderRadius:10,padding:11,gap:8},
  option:{minHeight:44,paddingVertical:7,borderBottomWidth:1,borderBottomColor:'#DCE8E1'},
  iconButton:{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center'},
  item:{minHeight:44,flexDirection:'row',alignItems:'center',gap:9,borderBottomWidth:1,borderBottomColor:'#DFE5DD',paddingVertical:7},
  flex:{flex:1,minWidth:0},
});
