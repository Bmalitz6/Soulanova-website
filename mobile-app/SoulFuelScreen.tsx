import { premiumStyles } from './design/styles';
import React,{useEffect,useRef,useState} from 'react';
import {Alert,Image,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Ionicons} from '@expo/vector-icons';
import Svg,{Circle} from 'react-native-svg';
import {CameraView,useCameraPermissions} from 'expo-camera';
import {lookupFoodByBarcode,type FoodProduct} from './openFoodFacts';
import {makeScannedFoodEntry,saveScannedFoodOnce,soulFuelDiaryStorageKey} from './foodScoreDiary';
import {FOOD_SCORE_METHOD} from './foodScoreEngine';
import { refreshMealReminderSuppression } from './notificationReminders';
import {SOULFUEL_RECIPES,SOULFUEL_RECIPE_CATEGORIES,filterSoulFuelRecipes} from './soulFuelRecipes';
import {foodDiaryMealSections,SOULFUEL_MEAL_CATEGORIES} from './foodDiaryPresentation';

const teal='#086B63',dark='#173238';
type Food={name:string;calories:number|null;protein:number|null;carbs:number|null;fat:number|null;portion:string;barcode?:string;source?:string;foodScore?:number|null;scoreBand?:string|null;sugar?:number|null;fiber?:number|null;saturatedFat?:number|null;sodiumMg?:number|null};
type Entry=Food&{id:string;day:string;meal:string};
const foods:Food[]=[
 {name:'Egg, large',portion:'1 egg',calories:72,protein:6.3,carbs:0.4,fat:4.8},
 {name:'Banana, medium',portion:'1 banana',calories:105,protein:1.3,carbs:27,fat:0.4},
 {name:'Greek yogurt, plain nonfat',portion:'170 g',calories:100,protein:17,carbs:6,fat:0},
 {name:'Oatmeal, cooked',portion:'1 cup',calories:154,protein:6,carbs:27,fat:3},
 {name:'Salmon, cooked',portion:'100 g',calories:206,protein:22,carbs:0,fat:12},
 {name:'Chicken breast, cooked',portion:'100 g',calories:165,protein:31,carbs:0,fat:3.6},
 {name:'Brown rice, cooked',portion:'1 cup',calories:216,protein:5,carbs:45,fat:1.8},
 {name:'Olive oil',portion:'1 tablespoon',calories:119,protein:0,carbs:0,fat:13.5},
 {name:'Avocado',portion:'1/2 medium',calories:160,protein:2,carbs:9,fat:15},
 {name:'Apple, medium',portion:'1 apple',calories:95,protein:0.5,carbs:25,fat:0.3},
 {name:'Chickpeas, cooked',portion:'1/2 cup',calories:135,protein:7,carbs:22,fat:2},
 {name:'Spinach, raw',portion:'1 cup',calories:7,protein:0.9,carbs:1.1,fat:0.1}
];
const dayKey=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const fmt=(n:number)=>Math.round(n).toLocaleString();
const foodScoreColor=(band:string)=>({Excellent:'#26745f',Good:'#478a60',Moderate:'#a17d2b',Limited:'#b56a32',Poor:'#a33e39'} as Record<string,string>)[band]||teal;
function ScoreGauge({score,band}:{score:number;band:string}){
 const radius=43,circumference=2*Math.PI*radius,color=foodScoreColor(band);
 return <View accessible accessibilityLabel={`FoodScore ${score} out of 100, ${band}`} style={styles.gaugeWrap}>
  <Svg width={108} height={108} viewBox="0 0 108 108" accessibilityElementsHidden>
   <Circle cx="54" cy="54" r={radius} stroke="#DCEAE2" strokeWidth="9" fill="none"/>
   <Circle cx="54" cy="54" r={radius} stroke={color} strokeWidth="9" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference*(1-score/100)} strokeLinecap="round" fill="none" rotation="-90" origin="54, 54"/>
  </Svg><View style={styles.gaugeCenter}><Text style={[styles.scoreNumber,{color}]}>{score}</Text><Text style={styles.gaugeOutOf}>/ 100</Text></View>
 </View>
}
function NutrientIndicator({label,value,unit,max,icon}:{label:string;value:number|null;unit:string;max:number;icon:React.ComponentProps<typeof Ionicons>['name']}){
 const ratio=value===null?0:Math.min(1,Math.max(0,value/max));
 return <View accessible accessibilityLabel={`${label}: ${value===null?'Unavailable':`${value} ${unit} per 100 grams`}`} style={styles.nutrientCard}>
  <View style={styles.nutrientHead}><Ionicons name={icon} size={15} color={teal}/><Text style={styles.nutrientLabel}>{label}</Text></View>
  <Text style={styles.nutrientValue}>{value===null?'Unavailable':`${Number(value.toFixed(1))} ${unit}`}</Text>
  <View style={styles.nutrientTrack}><View style={[styles.nutrientFill,{width:`${Math.round(ratio*100)}%`}]} /></View>
 </View>
}
export default function SoulFuelScreen({onBack,onOpenDashboard,memberId,initialMeal='Lunch',initialSection='home'}:{onBack:()=>void;onOpenDashboard:()=>void;memberId:string|null;initialMeal?:'Breakfast'|'Lunch'|'Dinner';initialSection?:'home'|'diary'}){
 const [section,setSection]=useState<'home'|'recipes'|'diary'|'lookup'|'recipe'|'foodscore'>(initialSection);
 const [entries,setEntries]=useState<Entry[]>([]);
 const [loaded,setLoaded]=useState(false);
 const [loadFailed,setLoadFailed]=useState(false);
 const [search,setSearch]=useState('');
 const [meal,setMeal]=useState<string>(initialMeal);
 const [selected,setSelected]=useState(0);
 const [recipeSearch,setRecipeSearch]=useState('');
 const [recipeCategory,setRecipeCategory]=useState('All');
 const [manual,setManual]=useState({name:'',portion:'1 serving',calories:'',protein:'',carbs:'',fat:''});
 const diaryKey=soulFuelDiaryStorageKey(memberId);
 const [permission,requestPermission]=useCameraPermissions();
 const [scannerOpen,setScannerOpen]=useState(false);
 const [barcode,setBarcode]=useState('');
 const [product,setProduct]=useState<FoodProduct|null>(null);
 const [imageFailed,setImageFailed]=useState(false);
 const [lookupBusy,setLookupBusy]=useState(false);
 const [lookupError,setLookupError]=useState('');
 const [scanId,setScanId]=useState('');
 const savingRef=useRef(false);
 const scanHandledRef=useRef(false);
 useEffect(()=>{let valid=true;void AsyncStorage.getItem(diaryKey).then(raw=>{if(valid&&raw){try{const a=JSON.parse(raw);if(Array.isArray(a))setEntries(a);else setLoadFailed(true)}catch{setLoadFailed(true)}}}).catch(()=>{if(valid){setLoadFailed(true);Alert.alert('Food diary issue','Saved diary could not be loaded. Existing data was left unchanged.')}}).finally(()=>{if(valid)setLoaded(true)});return()=>{valid=false}},[diaryKey]);
 useEffect(()=>{if(loaded&&!loadFailed)void AsyncStorage.setItem(diaryKey,JSON.stringify(entries)).catch(()=>Alert.alert('Storage problem','Your food diary could not be saved locally.'))},[entries,loaded,loadFailed,diaryKey]);
 useEffect(()=>{if(loaded&&!loadFailed&&memberId)void refreshMealReminderSuppression(memberId,entries).catch(()=>undefined)},[entries,loaded,loadFailed,memberId]);
 const today=dayKey();
 const todays=entries.filter(e=>e.day===today);
 const diaryMeals=foodDiaryMealSections(todays);
 const totals=todays.reduce((a,e)=>({calories:a.calories+(e.calories??0),protein:a.protein+(e.protein??0),carbs:a.carbs+(e.carbs??0),fat:a.fat+(e.fat??0)}),{calories:0,protein:0,carbs:0,fat:0});
 const add=(food:Food)=>{if(!loaded||loadFailed){Alert.alert('Food diary unavailable','Saved entries could not be read, so the diary was not changed.');return}setEntries(old=>[...old,{...food,id:Date.now().toString()+Math.random().toString(36).slice(2),day:dayKey(),meal}]);Alert.alert('Added to Food Diary',food.name);};
 const remove=(id:string)=>{if(!loaded||loadFailed){Alert.alert('Food diary unavailable','Saved entries could not be read, so the diary was not changed.');return}Alert.alert('Remove food?','Remove this entry from today?', [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>setEntries(a=>a.filter(e=>e.id!==id))}])};
 const addCustom=()=>{
  if(!loaded||loadFailed){Alert.alert('Food diary unavailable','Saved entries could not be read, so the diary was not changed.');return}
  const kcal=Number(manual.calories),protein=Number(manual.protein||0),carbs=Number(manual.carbs||0),fat=Number(manual.fat||0);
  if(!manual.name.trim()||!manual.calories.trim()||[kcal,protein,carbs,fat].some(x=>!Number.isFinite(x)||x<0||x>10000)){Alert.alert('Check your entry','Enter a food name, valid calories and optional nutrient amounts.');return}
  add({name:manual.name.trim(),portion:manual.portion.trim()||'1 serving',calories:kcal,protein,carbs,fat});
  setManual({name:'',portion:'1 serving',calories:'',protein:'',carbs:'',fat:''});
 };
 const tile=(name:string,detail:string,icon:React.ComponentProps<typeof Ionicons>['name'],to:typeof section)=><TouchableOpacity accessibilityRole="button" onPress={()=>setSection(to)} style={styles.tile}><View style={styles.tileIcon}><Ionicons name={icon} size={23} color={teal}/></View><View style={{flex:1}}><Text style={styles.tileTitle}>{name}</Text><Text style={styles.sub}>{detail}</Text></View><Ionicons name="chevron-forward" size={20} color={teal}/></TouchableOpacity>;
 const foodRow=(food:Food)=><TouchableOpacity key={food.name} onPress={()=>add(food)} style={styles.foodRow}><View style={{flex:1}}><Text style={styles.foodName}>{food.name}</Text><Text style={styles.sub}>{food.portion} · {food.calories===null?'Calories unavailable':`${fmt(food.calories)} kcal`} · {food.protein===null?'Protein unavailable':`${food.protein} g protein`}</Text></View><Ionicons name="add-circle-outline" color={teal} size={27}/></TouchableOpacity>;
 const requestScan=async()=>{setLookupError('');if(!permission?.granted){const result=await requestPermission();if(!result.granted){setLookupError('Camera access is off. You can enter the barcode manually.');return}}scanHandledRef.current=false;setScannerOpen(true)};
 const lookup=async(value=barcode)=>{setLookupBusy(true);setLookupError('');setProduct(null);setImageFailed(false);try{const result=await lookupFoodByBarcode(value);if(!result){setLookupError('No product was found for this barcode. Check the number or try another product.');return}setProduct(result);setScanId(`${Date.now()}-${Math.random().toString(36).slice(2)}`)}catch(error){setLookupError(error instanceof Error?error.message:'Food lookup is temporarily unavailable.')}finally{setLookupBusy(false)}};
 const saveProduct=async()=>{if(!product||!memberId||!loaded||loadFailed||savingRef.current)return;savingRef.current=true;try{const scanned=makeScannedFoodEntry(product,scanId,dayKey(),meal);const result=await saveScannedFoodOnce(AsyncStorage,memberId,scanned);setEntries(result.entries as Entry[]);Alert.alert(result.saved?'Added to Food Diary':'Already in Food Diary',product.name||`Barcode ${product.barcode}`)}catch{Alert.alert('Could not save','The food diary was not changed. Check device storage and try again.')}finally{savingRef.current=false}};
 const nfmt=(n:number|null,unit:string)=>n===null?'Unavailable':`${Number(n.toFixed(1)).toLocaleString()} ${unit}`;
 const productDetails=product&&<View style={styles.card}>
  <View style={styles.productHead}>{product.imageUrl&&!imageFailed?<Image source={{uri:product.imageUrl}} style={styles.productImage} resizeMode="contain" onError={()=>setImageFailed(true)}/>:<View style={[styles.productImage,styles.productPlaceholder]}><Ionicons name="nutrition-outline" color={teal} size={32}/></View>}<View style={{flex:1}}><Text style={styles.heading}>{product.name||'Product name unavailable'}</Text><Text style={styles.sub}>{product.brand||'Brand unavailable'} · Barcode {product.barcode}</Text><Text style={styles.sub}>Serving: {product.servingSize||'Unavailable'}</Text></View></View>
  {product.score.status==='scored'?<View style={styles.scoreBox}><ScoreGauge score={product.score.score} band={product.score.band}/><View style={{flex:1}}><Text style={styles.scoreBand}>{product.score.band}</Text><Text style={styles.sub}>Provisional Soulanova FoodScore · not medical advice</Text><Text style={styles.gaugeHint}>Separate from official Nutri-Score</Text></View></View>:<View style={styles.insufficient}><Text style={styles.scoreBand}>Insufficient data</Text><Text style={styles.sub}>A score needs verified per-100 g nutrition, ingredients, and a reported NOVA classification. Missing: {product.score.missing.join(', ')}.</Text></View>}
  <Text style={styles.label}>Nutrients per 100 g</Text><Text style={styles.nutrientScaleNote}>Bars are a capped visual scale, not a daily target.</Text><View style={styles.nutrientGrid}><NutrientIndicator label="Protein" value={product.per100g.proteinG} unit="g" max={25} icon="fitness-outline"/><NutrientIndicator label="Fiber" value={product.per100g.fiberG} unit="g" max={10} icon="leaf-outline"/><NutrientIndicator label="Sugar" value={product.per100g.sugarsG} unit="g" max={25} icon="cube-outline"/><NutrientIndicator label="Sodium" value={product.per100g.sodiumMg} unit="mg" max={1500} icon="water-outline"/><NutrientIndicator label="Saturated fat" value={product.per100g.saturatedFatG} unit="g" max={10} icon="ellipse-outline"/></View>
  <Text style={styles.label}>Nutrition per 100 g</Text><Text style={styles.sub}>Calories {nfmt(product.per100g.caloriesKcal,'kcal')} · Protein {nfmt(product.per100g.proteinG,'g')} · Carbohydrates {nfmt(product.per100g.carbohydratesG,'g')}</Text><Text style={styles.sub}>Sugar {nfmt(product.per100g.sugarsG,'g')} · Fiber {nfmt(product.per100g.fiberG,'g')} · Saturated fat {nfmt(product.per100g.saturatedFatG,'g')}</Text><Text style={styles.sub}>Sodium {nfmt(product.per100g.sodiumMg,'mg')}</Text>
  <Text style={styles.label}>Per serving (when reported)</Text><Text style={styles.sub}>Calories {nfmt(product.perServing.caloriesKcal,'kcal')} · Protein {nfmt(product.perServing.proteinG,'g')} · Carbohydrates {nfmt(product.perServing.carbohydratesG,'g')}</Text><Text style={styles.sub}>Sugar {nfmt(product.perServing.sugarsG,'g')} · Fiber {nfmt(product.perServing.fiberG,'g')} · Saturated fat {nfmt(product.perServing.saturatedFatG,'g')} · Sodium {nfmt(product.perServing.sodiumMg,'mg')}</Text>
  <Text style={styles.label}>Ingredients</Text><Text style={styles.sub}>{product.ingredients||'Unavailable'}</Text><Text style={styles.note}>Open Food Facts NOVA: {product.novaGroup??'Unavailable'} · Official Nutri-Score: {product.nutriScore||'Unavailable'} (separate from FoodScore).</Text>
  {product.score.status==='scored'&&<><Text style={styles.label}>Why this score</Text><Text style={styles.sub}>Nutrition {product.score.components.nutritionalBalance}/60 · Ingredients & processing {product.score.components.ingredientsProcessing}/25 · Whole-food & fiber {product.score.components.wholeFoodFiber}/15</Text>{product.score.positive.map(x=><Text key={x} style={styles.positive}>+ {x}</Text>)}{product.score.neutral.map(x=><Text key={x} style={styles.sub}>• {x}</Text>)}{product.score.negative.map(x=><Text key={x} style={styles.negative}>− {x}</Text>)}</>}
  <Text style={styles.attribution}>Product data and image: Open Food Facts · ODbL / CC BY-SA. Verify packaging; community data may be incomplete or incorrect.</Text>
  <TouchableOpacity accessibilityRole="button" disabled={!memberId||!loaded||loadFailed} style={[styles.button,(!memberId||!loaded||loadFailed)&&styles.disabled]} onPress={()=>void saveProduct()}><Text style={styles.buttonText}>{!memberId?'Sign in to save to your member diary':loadFailed?'Food diary unavailable':'Save to Food Diary'}</Text></TouchableOpacity>
 </View>;
 return <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
  <TouchableOpacity onPress={()=>section==='home'?onBack():setSection('home')}><Text style={styles.back}>‹ {section==='home'?'Soulanova':'SoulFuel Home'}</Text></TouchableOpacity>
  <Text style={styles.title}>SoulFuel</Text><Text style={styles.intro}>Nourish your body. Enjoy your food.</Text>
  {section==='home'&&<>
   <View style={styles.card}><Text style={styles.heading}>Today&apos;s Nutrition</Text><Text style={styles.sub}>Food logged today · {new Date().toLocaleDateString()}</Text>
    <Text style={styles.calories}>{fmt(totals.calories)} <Text style={styles.calUnit}>kcal</Text></Text><Text style={styles.sub}>Known logged calories</Text>
    <View style={styles.metrics}>{([{title:'Protein',value:totals.protein},{title:'Carbs',value:totals.carbs},{title:'Fat',value:totals.fat}]).map(m=><View key={m.title} style={styles.metric}><Text style={styles.metricNum}>{fmt(m.value)}g</Text><Text style={styles.sub}>{m.title}</Text></View>)}</View>
    <Text style={styles.note}>Totals include declared values only; products without per-serving values are not counted. This is not a calorie goal or exercise-calorie total.</Text>
   </View>
   {tile('Food Diary','Log meals and review today’s intake','restaurant-outline','diary')}
   {tile('FoodScore','Scan a barcode or enter it to review product nutrition','barcode-outline','foodscore')}
   <TouchableOpacity accessibilityRole="button" onPress={onOpenDashboard} style={styles.tile}><View style={styles.tileIcon}><Ionicons name="analytics-outline" size={23} color={teal}/></View><View style={{flex:1}}><Text style={styles.tileTitle}>My Health Metrics</Text><Text style={styles.sub}>Steps, activity, nutrition logs and measurements</Text></View><Ionicons name="chevron-forward" size={20} color={teal}/></TouchableOpacity>
   {tile('Recipes','78 recipes · Mediterranean collection and featured favorites','book-outline','recipes')}
  </>}
  {section==='diary'&&<>
   <Text style={styles.heading}>Today&apos;s Food Diary</Text><Text style={styles.sub}>{fmt(totals.calories)} kcal logged today</Text>
   {todays.length===0&&<Text style={styles.note}>No foods recorded yet. Tap Add Food to get started.</Text>}
   {diaryMeals.populated.map(({meal:mealName,entries:mealEntries})=><View key={mealName} style={styles.card}><Text style={styles.heading}>{mealName}</Text>{mealEntries.map(e=><TouchableOpacity key={e.id} accessibilityRole="button" accessibilityLabel={`Remove ${e.name} from ${mealName}`} onPress={()=>remove(e.id)} style={styles.foodRow}><View style={{flex:1}}><Text style={styles.foodName}>{e.name}</Text><Text style={styles.sub}>{e.portion} · {e.calories===null?'Calories unavailable':`${fmt(e.calories)} kcal`}</Text></View><Ionicons name="trash-outline" size={19} color="#9B4545"/></TouchableOpacity>)}</View>)}
   {todays.length>0&&diaryMeals.emptyMeals.length>0&&<Text style={styles.note}>No foods logged yet for {diaryMeals.emptyMeals.join(', ')}.</Text>}
   <TouchableOpacity style={styles.button} onPress={()=>setSection('lookup')}><Text style={styles.buttonText}>Add Food</Text></TouchableOpacity>
  </>}
  {section==='lookup'&&<>
   <Text style={styles.heading}>Food Lookup</Text><Text style={styles.note}>Starter reference foods only. Values are approximate and vary by brand and preparation. Confirm nutrition labels for precision.</Text>
   <Text style={styles.label}>Add to meal</Text><View style={styles.mealRow}>{SOULFUEL_MEAL_CATEGORIES.map(m=><TouchableOpacity key={m} accessibilityRole="button" accessibilityState={{selected:meal===m}} onPress={()=>setMeal(m)} style={[styles.chip,meal===m&&styles.chipActive]}><Text style={[styles.chipText,meal===m&&styles.chipTextActive]}>{m}</Text></TouchableOpacity>)}</View>
   <TextInput placeholder="Search foods…" style={styles.input} value={search} onChangeText={setSearch} accessibilityLabel="Search foods"/>
   {foods.filter(f=>f.name.toLowerCase().includes(search.trim().toLowerCase())).map(foodRow)}
   <View style={styles.card}><Text style={styles.heading}>Add a Food Manually</Text>
    {(['name','portion','calories','protein','carbs','fat'] as const).map(field=><TextInput key={field} accessibilityLabel={field} placeholder={field==='name'?'Food name':field==='portion'?'Portion (e.g., 1 cup)':field==='calories'?'Calories (required)':field.charAt(0).toUpperCase()+field.slice(1)+' grams (optional)'} keyboardType={['calories','protein','carbs','fat'].includes(field)?'decimal-pad':'default'} style={styles.input} value={manual[field]} onChangeText={v=>setManual(prev=>({...prev,[field]:v}))}/>)}
    <TouchableOpacity style={styles.button} onPress={addCustom}><Text style={styles.buttonText}>Save Food to Diary</Text></TouchableOpacity>
   </View>
  </>}
  {section==='foodscore'&&<>
   <View style={styles.foodHero}><View style={styles.foodHeroIcon}><Ionicons name="nutrition-outline" size={31} color={teal}/><Ionicons name="sparkles" size={14} color="#B98B49" style={styles.foodSparkle}/></View><View style={{flex:1}}><Text style={styles.heading}>FoodScore</Text><Text style={styles.sub}>A clearer look at what&apos;s in your food.</Text></View><Ionicons name="leaf-outline" size={25} color="#87A98C"/></View>
   <View style={styles.noteRow}><Ionicons name="information-circle-outline" size={16} color="#71857C"/><Text style={[styles.note,{flex:1,marginTop:0}]}>Product details are sourced from Open Food Facts and may be incomplete.</Text></View>
   <View style={styles.card}><Text style={styles.label}>Add to meal</Text><View style={styles.mealRow}>{['Breakfast','Lunch','Dinner','Snack'].map(m=><TouchableOpacity key={m} onPress={()=>setMeal(m)} style={[styles.chip,meal===m&&styles.chipActive]}><Text style={[styles.chipText,meal===m&&styles.chipTextActive]}>{m}</Text></TouchableOpacity>)}</View>
    <TouchableOpacity accessibilityRole="button" style={styles.scanCard} onPress={()=>void requestScan()}><View style={styles.scanIcon}><Ionicons name="barcode-outline" size={29} color={teal}/><View style={styles.scanLens}><Ionicons name="scan-outline" size={18} color="#FFF"/></View></View><View style={{flex:1}}><Text style={styles.scanTitle}>Scan a food barcode</Text><Text style={styles.sub}>Use your camera to look up the label</Text></View><Ionicons name="chevron-forward" size={20} color={teal}/></TouchableOpacity>
    {scannerOpen&&<View style={styles.cameraFrame}><CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{barcodeTypes:['ean13','ean8','upc_a','upc_e']}} onBarcodeScanned={({data})=>{if(scanHandledRef.current)return;scanHandledRef.current=true;setScannerOpen(false);setBarcode(data);void lookup(data)}} onMountError={()=>{setScannerOpen(false);setLookupError('The camera could not start. You can enter the barcode manually.')}}/><TouchableOpacity style={styles.cameraClose} onPress={()=>setScannerOpen(false)}><Text style={styles.buttonText}>Close scanner</Text></TouchableOpacity></View>}
    <Text style={styles.label}>Enter barcode manually</Text><View style={styles.barcodeRow}><TextInput accessibilityLabel="Food barcode" keyboardType="number-pad" placeholder="8–14 digit barcode" style={[styles.input,{flex:1,marginTop:0}]} value={barcode} onChangeText={setBarcode}/><TouchableOpacity accessibilityRole="button" disabled={lookupBusy} style={[styles.lookupButton,lookupBusy&&styles.disabled]} onPress={()=>void lookup()}><Text style={styles.buttonText}>{lookupBusy?'…':'Look up'}</Text></TouchableOpacity></View>
    {!!lookupError&&<Text accessibilityRole="alert" style={styles.error}>{lookupError}</Text>}
    {productDetails}
    <Text style={styles.note}>{FOOD_SCORE_METHOD}</Text>
   </View>
  </>}
  {section==='recipes'&&<>
   <Text style={styles.heading}>Mediterranean Recipes</Text><Text style={styles.sub}>75 recovered collection recipes and 3 existing featured favorites. Recipe nutrition is not calculated in this mobile view.</Text>
   <TextInput accessibilityLabel="Search recipes" placeholder="Search recipes or ingredients" style={styles.input} value={recipeSearch} onChangeText={setRecipeSearch}/>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recipeCategories}>{SOULFUEL_RECIPE_CATEGORIES.map(category=><TouchableOpacity key={category} accessibilityRole="button" accessibilityState={{selected:recipeCategory===category}} onPress={()=>setRecipeCategory(category)} style={[styles.chip,recipeCategory===category&&styles.chipActive]}><Text style={[styles.chipText,recipeCategory===category&&styles.chipTextActive]}>{category}</Text></TouchableOpacity>)}</ScrollView>
   {filterSoulFuelRecipes(recipeSearch,recipeCategory).map(recipe=><TouchableOpacity key={recipe.id} style={styles.tile} onPress={()=>{setSelected(SOULFUEL_RECIPES.findIndex(item=>item.id===recipe.id));setSection('recipe')}}><View style={{flex:1}}><Text style={styles.tileTitle}>{recipe.title}</Text><Text style={styles.sub}>{recipe.category} · {recipe.time} · {recipe.description}</Text></View><Ionicons name="chevron-forward" color={teal} size={20}/></TouchableOpacity>)}
   <Text style={styles.note}>The 75 recipe library is included verbatim from the existing Soulanova structured catalog. Recipe nutrition panels are not shown here. Public distribution still depends on the source content-rights review recorded by the website workstream.</Text>
  </>}
  {section==='recipe'&&<View style={styles.card}><Text style={styles.label}>{SOULFUEL_RECIPES[selected]?.category}</Text><Text style={styles.heading}>{SOULFUEL_RECIPES[selected]?.title}</Text><Text style={styles.sub}>{SOULFUEL_RECIPES[selected]?.description} · {SOULFUEL_RECIPES[selected]?.time}</Text><Text style={styles.label}>Ingredients</Text>{SOULFUEL_RECIPES[selected]?.ingredients.map((x,i)=><Text key={`${i}:${x}`} style={styles.recipeItem}>• {x}</Text>)}<Text style={styles.label}>Directions</Text>{SOULFUEL_RECIPES[selected]?.steps.map((x,i)=><Text key={`${i}:${x}`} style={styles.recipeItem}>{i+1}. {x}</Text>)}<Text style={styles.note}>Recipe nutrition is not calculated in this mobile view. Log foods or use a verified label to track calories.</Text></View>}
  <Text style={styles.footer}>Food diary entries remain on this device and are separated by signed-in member. FoodScore readings are not uploaded to Supabase. Open Food Facts data is community-contributed; source attribution is provided.</Text>
 </ScrollView>
}
const styles=StyleSheet.create(premiumStyles({
 page:{flex:1,backgroundColor:'#F7F8F5'},content:{paddingHorizontal:20,paddingTop:75,paddingBottom:50},back:{color:teal,fontWeight:'700',fontSize:16,marginBottom:15},title:{color:dark,fontSize:34,fontWeight:'800'},intro:{fontSize:15,color:'#748A80',marginTop:5,marginBottom:20},recipeCategories:{gap:7,paddingVertical:10},
 foodHero:{backgroundColor:'#EAF3ED',borderRadius:20,padding:17,marginBottom:10,flexDirection:'row',alignItems:'center',gap:13,borderWidth:1,borderColor:'#DCE9E1'},foodHeroIcon:{width:52,height:52,borderRadius:17,backgroundColor:'#FFFFFF',alignItems:'center',justifyContent:'center'},foodSparkle:{position:'absolute',right:4,top:3,backgroundColor:'#FFF',borderRadius:8},noteRow:{flexDirection:'row',alignItems:'flex-start',gap:7,marginBottom:8},scanCard:{backgroundColor:'#F2F7F3',borderWidth:1,borderColor:'#DCE9E1',borderRadius:16,padding:14,marginTop:12,flexDirection:'row',alignItems:'center',gap:12},scanIcon:{width:48,height:48,borderRadius:14,backgroundColor:'#E1EFE7',alignItems:'center',justifyContent:'center'},scanLens:{position:'absolute',right:-4,bottom:-4,width:24,height:24,borderRadius:12,backgroundColor:teal,alignItems:'center',justifyContent:'center',borderWidth:2,borderColor:'#F2F7F3'},scanTitle:{fontSize:15,fontWeight:'800',color:dark,marginBottom:3},gaugeWrap:{width:108,height:108,alignItems:'center',justifyContent:'center'},gaugeCenter:{position:'absolute',alignItems:'center',justifyContent:'center'},gaugeOutOf:{color:'#73867D',fontSize:10,marginTop:-3},gaugeHint:{fontSize:11,color:'#6E847A',marginTop:4},nutrientScaleNote:{fontSize:11,color:'#75877E',marginBottom:8},nutrientGrid:{flexDirection:'row',flexWrap:'wrap',gap:8},nutrientCard:{flexBasis:'48%',flexGrow:1,minWidth:120,padding:10,borderRadius:12,backgroundColor:'#F5F8F5',borderWidth:1,borderColor:'#E7EEE9'},nutrientHead:{flexDirection:'row',alignItems:'center',gap:5},nutrientLabel:{fontSize:11,fontWeight:'700',color:'#526C63'},nutrientValue:{fontSize:14,fontWeight:'800',color:dark,marginTop:5},nutrientTrack:{height:4,borderRadius:3,backgroundColor:'#DFE9E2',marginTop:7,overflow:'hidden'},nutrientFill:{height:4,borderRadius:3,backgroundColor:'#71A08A'},
 card:{backgroundColor:'white',borderRadius:18,padding:19,marginBottom:14,borderWidth:1,borderColor:'#E0EAE4'},heading:{fontSize:21,fontWeight:'800',color:dark,marginBottom:8},calories:{fontSize:40,fontWeight:'800',color:teal,marginTop:10},calUnit:{fontSize:15,fontWeight:'600'},metrics:{flexDirection:'row',gap:8,marginTop:13},metric:{flex:1,backgroundColor:'#ECF5F1',padding:10,borderRadius:12,alignItems:'center'},metricNum:{fontWeight:'800',fontSize:18,color:teal},note:{fontSize:12,color:'#74857C',lineHeight:19,marginTop:10},sub:{fontSize:13,color:'#72867E',lineHeight:19},tile:{backgroundColor:'white',borderRadius:17,marginBottom:12,borderWidth:1,borderColor:'#E0EAE4',padding:17,flexDirection:'row',alignItems:'center',gap:13},tileIcon:{backgroundColor:'#E5F2EC',width:46,height:46,borderRadius:12,alignItems:'center',justifyContent:'center'},tileTitle:{color:dark,fontSize:18,fontWeight:'800',marginBottom:4},foodRow:{flexDirection:'row',alignItems:'center',paddingVertical:13,borderBottomWidth:1,borderBottomColor:'#E5ECE7'},foodName:{color:dark,fontWeight:'700',fontSize:15},input:{padding:13,borderWidth:1,borderColor:'#D6E4DD',borderRadius:11,backgroundColor:'#FFFFFF',fontSize:15,marginTop:10},label:{fontSize:15,color:dark,fontWeight:'800',marginTop:16,marginBottom:5},mealRow:{flexDirection:'row',flexWrap:'wrap',gap:7,marginVertical:9},chip:{paddingVertical:9,paddingHorizontal:12,borderRadius:20,backgroundColor:'#E8F0EA'},chipActive:{backgroundColor:teal},chipText:{color:dark,fontSize:12,fontWeight:'700'},chipTextActive:{color:'white'},button:{backgroundColor:teal,padding:15,borderRadius:12,alignItems:'center',marginTop:14},buttonText:{fontWeight:'800',color:'white',fontSize:16},recipeItem:{color:dark,fontSize:15,lineHeight:24,marginVertical:4},footer:{marginTop:25,color:'#82978F',fontSize:12,lineHeight:19},productHead:{flexDirection:'row',gap:12,alignItems:'center'},productImage:{width:82,height:82,borderRadius:13,borderWidth:1,borderColor:'#E0EAE4'},productPlaceholder:{alignItems:'center',justifyContent:'center',backgroundColor:'#EAF3EF'},scoreBox:{marginTop:16,backgroundColor:'#EAF3EF',padding:14,borderRadius:14,flexDirection:'row',alignItems:'center',gap:14},scoreNumber:{fontSize:42,fontWeight:'900',color:teal},scoreBand:{fontSize:20,fontWeight:'800',color:dark},insufficient:{marginTop:16,backgroundColor:'#F7F2E7',padding:14,borderRadius:14},positive:{color:'#19735C',fontSize:13,lineHeight:19},negative:{color:'#9B4545',fontSize:13,lineHeight:19},attribution:{fontSize:11,color:'#71857C',lineHeight:17,marginTop:12},cameraFrame:{height:280,borderRadius:16,overflow:'hidden',marginTop:14,backgroundColor:'#102623'},cameraClose:{position:'absolute',right:12,top:12,backgroundColor:teal,padding:10,borderRadius:10},barcodeRow:{flexDirection:'row',gap:8,marginTop:12,alignItems:'center'},lookupButton:{backgroundColor:teal,padding:15,borderRadius:12},disabled:{opacity:.5},error:{color:'#9B3030',fontSize:13,marginTop:10}
},{"title":"title","intro":"body","back":"backLink","card":"surface","recipeItem":"surface","foodHero":"softSurface","tile":"surface","heading":"section","input":"input","button":"primary","buttonText":"primaryText","note":"caption"}));
