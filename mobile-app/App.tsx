import {endSyntheticRound} from './soulgolf/roundWatch';
import SoulGolfHostScreen from './soulgolf/SoulGolfHostScreen';
import { canOpenGolfOwnerPreview, canOpenGolfDevelopmentMember, requestGolfOwnerEntry, requestGolfDevelopmentMemberEntry } from './soulgolf/ownerPreview';
import { golfMemberBetaEnabled, productionGolfEnabled } from './soulgolf/internalTestFlightPolicy';
import { ownerFieldTestEnabled } from './soulgolf/ownerFieldTest';
import { prepareSoulGolfProgramOrder } from './soulgolf/programOrder';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseProjectUrl } from './supabase';
import MemberScreen from './MemberScreen';
import {appleMembershipEnabled} from './appleMembership';
import MemberManagerScreen, {memberManagerRequest} from './MemberManagerScreen';
import SupportCenterScreen from './SupportCenterScreen';
import NotificationsSettingsScreen from './NotificationsSettingsScreen';
import SoulWalkScreen from './SoulWalkScreen';
import ActivityChallengesScreen from './ActivityChallengesScreen';
import {challengeInviteCodeFromLink} from './soulwalk/challengeInvite';
import SoulFuelScreen from './SoulFuelScreen';
import * as Notifications from 'expo-notifications';
import * as Application from 'expo-application';
import { addReminderForegroundRefresh, setActiveReminderMember } from './notificationReminders';
import MeditationScreen from './MeditationScreen';
import { resolveMemberMeditationAudio } from './meditationMemberAudio';
import TaiChiScreen from './TaiChiScreen';
import SoulStrengthScreen from './SoulStrengthScreen';
import ChairYogaScreen from './ChairYogaScreen';
import {chairYogaMemberMediaConfigured} from './chairYogaMemberMedia';
import YogaDiscoveryScreen from './YogaDiscoveryScreen';
import YogaProgramSelectionScreen from './YogaProgramSelectionScreen';
import { chairYogaPreviewAccess } from './chairYogaAccess';
import { canOpenChairYogaOwnerPreview, chairYogaOwnerUserId } from './chairYogaOwnerGate';
import { visibleYogaProgramCards } from './yogaNavigation';
import SoulStretchScreen from './SoulStretchScreen';
import MemberProgramAccessPrompt from './MemberProgramAccessPrompt';
import {hasAuthenticatedMember, parseAllAccessDecision, protectedProgramForScreen} from './memberProgramAccess';
import DashboardScreen from './DashboardScreen';
import {PlatformBuildInfoButton, ProgramBuildInfoLayer} from './PlatformBuildInfo';
import HomeHero from './HomeHero';
import {colors as brandColors} from './design/tokens';
import { premiumImages } from './soulgolf/canonical/src/theme/assets';
import { editorialFont } from './soulgolf/canonical/src/components/ui';
import {APPROVED_PROGRAMS,findApprovedProgram} from './programLineup';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, ImageBackground, StatusBar,
  SafeAreaView, Alert, AppState, Linking, Platform, Share, useWindowDimensions
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

const TEAL = brandColors.teal;
const DARK = brandColors.ink;
const BG = brandColors.canvas;

const images = {
  walk: 'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=900&q=85',
  tai: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=900&q=85',
  meditation: 'https://images.unsplash.com/photo-1500534623283-312aade485b7?w=900&q=85',
  strength: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=900&q=85',
  fuel: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=900&q=85',
  yoga: require('./assets/programs/yoga.jpg'),
  stretching: require('./assets/programs/stretching-instructor-approved.png'),
};

const GOLF_CARD = { title: 'SoulGolf', subtitle: 'Find a course and play a round', tag: 'BETA', image: 'golf', screen: 'golf' } as const;
type ProgramCardItem = typeof APPROVED_PROGRAMS[number] | typeof GOLF_CARD;
const programs = prepareSoulGolfProgramOrder<ProgramCardItem>(visibleYogaProgramCards(APPROVED_PROGRAMS), GOLF_CARD, item => item.title);
const golfPreviewEnabled = ((typeof __DEV__ !== 'undefined' && __DEV__) || ownerFieldTestEnabled) && process.env.EXPO_PUBLIC_SOULGOLF_OWNER_PREVIEW === 'true';
const golfOwnerId = process.env.EXPO_PUBLIC_SOULGOLF_OWNER_USER_ID ?? null;
const MEMBERSHIP_REQUEST_NUMBER = '845-497-6548';

const membershipKeywords = {'VIP': 'VIP', 'Friends': 'FRIENDS', 'Regular Membership': 'HEALTHY'} as const;
function shareMembershipRequest(offer: keyof typeof membershipKeywords) {
  const message = `I'd like to invite you to Soulanova ${offer}. Text ${membershipKeywords[offer]} to ${MEMBERSHIP_REQUEST_NUMBER} to request your invitation.`;
  void Share.share({message}).catch(() => {
    Alert.alert('Share invitation', 'The share menu could not open. Please try again.');
  });
}

const golfDevelopmentProjectRef = process.env.EXPO_PUBLIC_SOULGOLF_DEVELOPMENT_PROJECT_REF ?? null;

function ProgramCard({ item, onOpen }: { item: typeof programs[number], onOpen: (title:string) => void }) {
  const isYogaDiscovery = item.title === 'Yoga';
  const { width, fontScale } = useWindowDimensions();
  const stackArrow = width <= 350 || fontScale >= 1.3;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={item.title === 'SoulGolf' ? 'SoulGolf Beta' : item.title}
      activeOpacity={0.85}
      onPress={() => onOpen(item.title)}
      style={styles.programCard}
    >
      <ImageBackground
        source={item.image==='golf'?premiumImages.hero:item.image===null?images.stretching:item.image==='yoga'?images.yoga:{uri:images[item.image]}}
        imageStyle={{ borderRadius: 20 }}
      >
        <LinearGradient
          colors={item.title==='SoulGolf'?['rgba(0,18,16,0.04)','rgba(0,18,16,0.65)','rgba(0,18,16,0.94)']:['transparent', 'rgba(5,30,30,0.88)']}
          locations={item.title==='SoulGolf'?[0,0.5,1]:undefined}
          style={styles.programGradient}
        >
          <Text style={styles.programTag}>{item.title === 'SoulGolf' ? 'EXPLORE THE COURSE' : isYogaDiscovery ? 'YOGA · DISCOVERY' : `${item.tag}${item.screen===null?' · IN DEVELOPMENT':''}`}</Text>
          <View style={[styles.programRow, stackArrow && styles.programRowStacked]}>
            <View style={stackArrow ? undefined : styles.programCopy}>
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[styles.programTitle, item.title === 'SoulGolf' && styles.golfTitle]}
              >
                {item.title}
              </Text>
              <Text style={styles.programSubtitle}>{item.title === 'SoulGolf' ? 'Your next round starts here.' : isYogaDiscovery ? '36 Chair Yoga workouts · discovery only' : item.screen===null?'Mobile program in development':item.subtitle}</Text>
            </View>
            <View style={[styles.arrowCircle, stackArrow && styles.arrowCircleStacked]}>
              <Ionicons name="arrow-forward" size={19} color={TEAL} />
            </View>
          </View>
        </LinearGradient>
      </ImageBackground>
    </TouchableOpacity>
  );
}

type AppScreen = 'home' | 'walk' | 'fuel' | 'account' | 'notifications' | 'meditation' | 'taichi' |
  'strength' | 'stretching' | 'chairYoga' | 'yogaDiscovery' | 'yogaSelection' | 'programs' | 'progress' |
  'dashboard' | 'golf' | 'golfDiagnostics' | 'memberManager' | 'support' | 'challenges';

export default function App() {
  const [selectedScreen, setSelectedScreen] = useState<AppScreen>('home');
  const [challengeBack,setChallengeBack]=useState<'walk'|'dashboard'|'progress'>('progress');
  const [challengeInvite,setChallengeInvite]=useState<{code:string;request:number}|null>(null);
  const challengeInviteSequence=useRef(0);
  const [managerMember, setManagerMember] = useState<string|null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady,setAuthReady]=useState(false);
  const signedInMember=hasAuthenticatedMember({clientConfigured:!!supabase,memberId:session?.user.id,anonymous:session?.user.is_anonymous===true});
  const screen:AppScreen = challengeInvite ? (signedInMember ? 'challenges' : 'account') : selectedScreen;
  const setScreen=useCallback((destination:AppScreen)=>{
    setChallengeInvite(null);
    setSelectedScreen(destination);
  },[]);
  const [memberAccess, setMemberAccess] = useState<{ memberId: string; status: 'checking' | 'active' | 'inactive' | 'unavailable' } | null>(null);
  const [memberAccessRevision, setMemberAccessRevision] = useState(0);
  const refreshMemberAccess = useCallback(() => setMemberAccessRevision(value=>value+1),[]);
  const [golfMemberRevision, setGolfMemberRevision] = useState(0);
  const golfOpenSequence = useRef(0);
  const cancelGolfEntry = useCallback(() => { golfOpenSequence.current++; }, []);
  const [fuelReminderMeal, setFuelReminderMeal] = useState<'Breakfast'|'Lunch'|'Dinner'>('Lunch');
  const [fuelReminderRevision, setFuelReminderRevision] = useState(0);
  const memberId=useRef<string|null>(null);
  const currentGolfMember = useCallback(() => memberId.current, []);
  const closeGolf = useCallback(() => setScreen('programs'), [setScreen]);
  const ownerContextFor = (member: string | null, anonymous: boolean, revision: number) => ({ development: (typeof __DEV__ !== 'undefined' && __DEV__) || ownerFieldTestEnabled || golfMemberBetaEnabled, enabled: golfPreviewEnabled || golfMemberBetaEnabled, ownerId: golfPreviewEnabled ? golfOwnerId : null, projectUrl: supabaseProjectUrl, developmentProjectRef: golfDevelopmentProjectRef, memberId: member, anonymous, revision });
  const signedInProductionGolfMember=productionGolfEnabled && !!supabase && !!session?.user.id &&
    session.user.is_anonymous!==true && memberAccess?.memberId===session.user.id && memberAccess.status==='active';
  const golfMemberAccess = signedInProductionGolfMember || canOpenGolfDevelopmentMember(ownerContextFor(session?.user.id ?? null, session?.user.is_anonymous === true, golfMemberRevision));
  const ownerGolfPreview = canOpenGolfOwnerPreview(ownerContextFor(session?.user.id ?? null, session?.user.is_anonymous === true, golfMemberRevision));
  const processedNotificationResponses = useRef(new Set<string>());
  const [chairYogaWorkoutId,setChairYogaWorkoutId]=useState<string>();
  const chairYogaOwnerPreview = canOpenChairYogaOwnerPreview(chairYogaPreviewAccess.canOpen, session?.user.id, chairYogaOwnerUserId);
  const chairYogaMemberPlayback = chairYogaMemberMediaConfigured && !!session?.user.id && !session.user.is_anonymous;
  useEffect(() => addReminderForegroundRefresh(() => memberId.current), []);
  useEffect(() => {
    let active = true;
    let receivedInvite = false;
    const open = (url: string | null) => {
      const code = challengeInviteCodeFromLink(url);
      if (!active || !code) return;
      receivedInvite = true;
      golfOpenSequence.current++;
      setChallengeInvite({code, request: ++challengeInviteSequence.current});
    };
    const subscription = Linking.addEventListener('url', ({url}) => open(url));
    void Linking.getInitialURL().then(url => {
      if (!receivedInvite) open(url ?? null);
    }).catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, []);
  const reportingMember = session?.user && !session.user.is_anonymous ? session.user.id : null;
  useEffect(() => {
    if (!reportingMember || (screen !== 'account' && screen !== 'memberManager') || Platform.OS !== 'ios') return;
    let live = true;
    function checkAccess() {
      if (!reportingMember) return;
      void memberManagerRequest<{role:string}>(reportingMember,'?view=access')
        .then(result=>{if(live)setManagerMember(result.role==='platform_admin'?reportingMember:null);})
        .catch(()=>{if(live)setManagerMember(null);});
    }
    checkAccess();
    const subscription=AppState.addEventListener('change',state=>{if(state==='active')checkAccess();});
    return ()=>{live=false;subscription.remove();};
  },[reportingMember,screen]);
  useEffect(() => {
    const client = supabase;
    const platform = Platform.OS;
    const version = Application.nativeApplicationVersion;
    const build = Application.nativeBuildVersion;
    if (!client || !reportingMember || !version || !build || (platform !== 'ios' && platform !== 'android')) return;
    let lastReportedAt = 0;
    let pending = false;
    async function report() {
      if (!client || pending || AppState.currentState !== 'active' ||
          memberId.current !== reportingMember || Date.now() - lastReportedAt < 86_400_000) return;
      pending = true;
      try {
        const {error} = await client.rpc('membership_report_app_build', {
          p_platform: platform, p_app_version: version, p_build_number: build,
        });
        if (!error) lastReportedAt = Date.now();
      } catch { /* Build reporting does not block member access. */ }
      finally { pending = false; }
    }
    void report();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void report(); });
    return () => subscription.remove();
  }, [reportingMember]);

  useEffect(() => {
    let active=true;
    let authEventReceived=false;
    let signedInAccount:string|null=null;
    if (!supabase){void setActiveReminderMember(null).catch(()=>undefined);void Promise.resolve().then(()=>{if(active)setAuthReady(true)});return()=>{active=false};}
    const applySession=(next:Session|null)=>{
      if(!active)return;
      const nextId=next?.user.id??null;
      const nextAccount=next?.user.is_anonymous===true?null:nextId;
      if(signedInAccount&&signedInAccount!==nextAccount)setChallengeInvite(null);
      signedInAccount=nextAccount;
      // Invalidate old reminder jobs at the auth boundary, before React effects.
      void setActiveReminderMember(nextId).catch(error => {
        if (__DEV__) console.warn('[SoulanovaReminders] Could not refresh member schedule', error instanceof Error ? error.message : 'unknown error');
      });
      if(!nextId||memberId.current&&nextId!==memberId.current)void endSyntheticRound();
      if(nextId!==memberId.current){
        golfOpenSequence.current++;
        setGolfMemberRevision(value => value + 1);
        memberId.current=nextId;
        // Keep a completed Freestyle mounted while its modal reauthenticates.
        // Leaving or switching the authenticated account closes every protected
        // program, including an active SoulWalk screen. Local workout/media
        // views must not remain mounted after the member session changes.
        setSelectedScreen(current=>appleMembershipEnabled&&current==='account'?'account':nextId?'home':current==='account'?'account':'home');
      }
      setSession(next);setAuthReady(true);
    };
    const {data: listener} = supabase.auth.onAuthStateChange((_event,next)=>{authEventReceived=true;applySession(next)});
    void supabase.auth.getSession().then(({data})=>{if(!authEventReceived)applySession(data.session)}).catch(()=>{if(active)setAuthReady(true)});
    return () => {active=false;cancelGolfEntry();listener.subscription.unsubscribe();};
  }, [cancelGolfEntry]);
  useEffect(() => {
    const currentId = session?.user.id;
    if (!authReady || !currentId || session?.user.is_anonymous === true || !supabase) {
      return;
    }
    let current = true;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => { timeoutId = setTimeout(() => reject(new Error('membership_check_timeout')), 12000); });
    void Promise.race([supabase.rpc('soulanova_get_my_all_access'), timeout]).then(({data, error}: any) => {
      if (!current) return;
      if (error) { setMemberAccess({ memberId: currentId, status: 'unavailable' }); return; }
      const decision = parseAllAccessDecision(data, currentId);
      setMemberAccess({ memberId: currentId, status: decision.status === 'active' ? 'active' : decision.status === 'inactive' ? 'inactive' : 'unavailable' });
    }).catch(() => {
      if (current) setMemberAccess({ memberId: currentId, status: 'unavailable' });
    }).finally(() => { if (timeoutId) clearTimeout(timeoutId); });
    return () => { current = false; if (timeoutId) clearTimeout(timeoutId); };
  }, [authReady, session?.user.id, session?.user.is_anonymous, memberAccessRevision]);
  useEffect(()=>{
    if(!appleMembershipEnabled||!session?.user.id||session.user.is_anonymous)return;
    const subscription=AppState.addEventListener('change',state=>{if(state==='active')refreshMemberAccess();});
    return ()=>subscription.remove();
  },[session?.user.id,session?.user.is_anonymous,refreshMemberAccess]);
  useEffect(() => {
    if (!authReady) return;
    const openFromResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const responseId = response.notification.request.identifier;
      if (processedNotificationResponses.current.has(responseId)) return;
      processedNotificationResponses.current.add(responseId);
      const data = response.notification.request.content.data as Record<string, unknown> | undefined;
      if (!data || data.memberId !== session?.user.id || typeof data.destination !== 'string') return;
      const destination = data.destination;
      if (destination === 'fuel') {
        golfOpenSequence.current++;
        const meal = data.meal === 'Breakfast' || data.meal === 'Lunch' || data.meal === 'Dinner' ? data.meal : 'Lunch';
        setFuelReminderMeal(meal);
        setFuelReminderRevision(value => value + 1);
        setScreen('fuel');
      } else if (destination === 'strength' || destination === 'walk' || destination === 'meditation') {
        golfOpenSequence.current++;
        setScreen(destination);
      } else if(destination==='dashboard') {
        golfOpenSequence.current++;
        setScreen('dashboard');
      }
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    void Notifications.getLastNotificationResponseAsync().then(openFromResponse).catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(response => openFromResponse(response));
    return () => subscription.remove();
  }, [authReady, session?.user.id, setScreen]);
  const openProgram=(title:string)=>{
    golfOpenSequence.current++;
    if (title === 'SoulGolf') {
      if(productionGolfEnabled){
        const id=session?.user.id, client=supabase, attempt=golfOpenSequence.current;
        if(!id||!client||session?.user.is_anonymous){setScreen('account');return;}
        void (async()=>{
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 12000);
          try{
            const {data,error}=await client.rpc('soulanova_get_my_all_access').abortSignal(controller.signal);
            if(golfOpenSequence.current!==attempt||memberId.current!==id)return;
            const decision=error?{status:'invalid' as const}:parseAllAccessDecision(data,id);
            if(decision.status==='active'){
              setMemberAccess({memberId:id,status:'active'});
              setScreen('golf');
            }else{
              setMemberAccess({memberId:id,status:decision.status==='inactive'?'inactive':'unavailable'});
              if(decision.status==='inactive'&&appleMembershipEnabled)setScreen('account');
              else Alert.alert('SoulGolf unavailable',decision.status==='inactive'?'An active Soulanova membership is required.':'Member access could not be verified. Try again.');
            }
          }catch{
            if(golfOpenSequence.current===attempt&&memberId.current===id)Alert.alert('SoulGolf unavailable','Member access could not be verified. Try again.');
          }finally{
            clearTimeout(timeout);
          }
        })();
        return;
      }
      if(!hasAuthenticatedMember({clientConfigured:!!supabase,memberId:session?.user.id,anonymous:session?.user.is_anonymous===true})) {setScreen('golf');return;}
      if(!golfMemberAccess){Alert.alert('SoulGolf unavailable','Sign in to an eligible Soulanova Development account to continue.');return;}
      void requestGolfDevelopmentMemberEntry(supabase, () => ownerContextFor(memberId.current, session?.user.is_anonymous === true, golfOpenSequence.current), () => setScreen('golf')).then(opened=>{
        if(!opened)Alert.alert('SoulGolf sign-in required','Sign in to your eligible Soulanova Development account, then try again.');
      });
      return;
    }
    const program=findApprovedProgram(title);
    if(!program)return;
    if(title==='Yoga'){setScreen('yogaDiscovery');return;}
    if(program.screen)setScreen(program.screen);
    else Alert.alert(program.title,'This mobile program is in development.');
  };
  const openGolfSnapshotDiagnostics=()=>{
    if(!ownerFieldTestEnabled||!ownerGolfPreview||!session?.user.id)return;
    golfOpenSequence.current++;
    const sequence=golfOpenSequence.current;
    void requestGolfOwnerEntry(supabase,()=>ownerContextFor(memberId.current,session.user.is_anonymous===true,sequence),()=>setScreen('golfDiagnostics')).then(opened=>{
      if(!opened)Alert.alert('SoulGolf sign-in required','Sign in with the authorized owner Development account, then try again.');
    });
  };
  const navigate=useCallback((tab:'home'|'fuel'|'progress'|'account')=>{
    golfOpenSequence.current++;
    setScreen(tab);
  },[setScreen]);
  const closeChallenges=()=>setScreen(challengeInvite?'progress':challengeBack);
  const activeTab=screen==='programs'||screen==='dashboard'?'home':screen==='challenges'?'progress':screen;
  const frame=(content:React.ReactNode,programName='Soulanova')=>(
    <View style={styles.appFrame}>
      <View style={styles.screenContent}>
        {screen==='home'||screen==='programs'?content:
          <ProgramBuildInfoLayer programName={programName} onHome={()=>navigate('home')} onBack={()=>screen==='challenges'?closeChallenges():navigate(screen==='notifications'||screen==='memberManager'||screen==='support'?'account':'home')}>
            {content}
          </ProgramBuildInfoLayer>}
      </View>
      <SafeAreaView style={styles.navigation}>
        <View style={styles.navigationRow}>
          {([
            ['home','Home','home-outline'],
            ['fuel','SoulFuel','nutrition-outline'],
            ['progress','Progress','stats-chart-outline'],
            ['account','Account','person-outline'],
          ] as const).map(([tab,label,icon])=>{
            const selected=activeTab===tab;
            return <TouchableOpacity key={tab} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected}} onPress={()=>navigate(tab)} style={styles.navigationTab}>
              <Ionicons name={icon} size={21} color={selected?TEAL:'#74847A'}/>
              <Text style={[styles.navigationLabel,selected&&styles.navigationSelected]}>{label}</Text>
            </TouchableOpacity>;
          })}
        </View>
      </SafeAreaView>
    </View>
  );
  if(!authReady)return <SafeAreaView style={styles.safe}><Text style={styles.footer}>Restoring your member session…</Text></SafeAreaView>;

  const protectedProgramName=protectedProgramForScreen(screen);
  if(protectedProgramName){
    const gateState: 'sign-in' | 'checking' | 'membership-required' | 'unavailable' = !signedInMember
      ? 'sign-in'
      : !memberAccess || memberAccess.memberId !== session?.user.id || memberAccess.status === 'checking'
        ? 'checking'
        : memberAccess.status === 'active' ? 'checking' : memberAccess.status === 'inactive' ? 'membership-required' : 'unavailable';
    if(memberAccess?.status!=='active' || memberAccess.memberId!==session?.user.id) return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName={protectedProgramName}><MemberProgramAccessPrompt programName={protectedProgramName} state={gateState} onSignIn={()=>setScreen('account')} onRetry={()=>{const id=session?.user.id;if(!id||!supabase)return;setMemberAccess({memberId:id,status:'checking'});void (async()=>{try{const {data,error}=await supabase.rpc('soulanova_get_my_all_access');const decision=error?{status:'invalid' as const}:parseAllAccessDecision(data,id);setMemberAccess({memberId:id,status:decision.status==='active'?'active':decision.status==='inactive'?'inactive':'unavailable'});}catch{setMemberAccess({memberId:id,status:'unavailable'});}})();}} onBack={()=>setScreen('programs')}/></ProgramBuildInfoLayer>;
  }

  if (screen === 'golf' && golfMemberAccess && session?.user.id) return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="SoulGolf"><SoulGolfHostScreen key={`${session.user.id}:${golfMemberRevision}:golf`} memberId={session.user.id} currentMemberId={currentGolfMember} ownerContext={()=>ownerContextFor(memberId.current, session.user.is_anonymous === true, golfMemberRevision)} onBack={closeGolf}/></ProgramBuildInfoLayer>;
  if (screen === 'golfDiagnostics' && ownerGolfPreview && session?.user.id) return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="SoulGolf"><SoulGolfHostScreen key={`${session.user.id}:${golfMemberRevision}:golfDiagnostics`} memberId={session.user.id} currentMemberId={currentGolfMember} ownerContext={()=>ownerContextFor(memberId.current, session.user.is_anonymous === true, golfMemberRevision)} onBack={closeGolf} diagnosticOnly/></ProgramBuildInfoLayer>;
  if (screen === 'memberManager') return frame(reportingMember && managerMember===reportingMember
    ? <MemberManagerScreen key={reportingMember} memberId={reportingMember}/>
    : <Text style={styles.footer}>Administrator sign-in required.</Text>);
  if (screen === 'support') return frame(<SupportCenterScreen/>);
  if (screen === 'account') return frame(<View style={styles.screenContent}>
    {challengeInvite&&<Text style={styles.footer}>Sign in to join your SoulWalk challenge.</Text>}
    <MemberScreen onBack={()=>navigate('home')} onOpenNotifications={() => setScreen('notifications')} onOpenSupport={()=>setScreen('support')} emailSignedIn={signedInMember?session?.user.email??null:null} memberId={signedInMember?session?.user.id??null:null} onMembershipChanged={refreshMemberAccess} onOpenPrograms={()=>setScreen('programs')}/><TouchableOpacity accessibilityRole="button" onPress={()=>setScreen('fuel')} style={styles.accountLink}><Ionicons name="nutrition-outline" size={19} color={TEAL}/><Text style={styles.navigationSelected}>SoulFuel · Nutrition & food diary</Text><Ionicons name="chevron-forward" size={18} color={TEAL}/></TouchableOpacity>
    {reportingMember && managerMember===reportingMember && <TouchableOpacity
      accessibilityRole="button"
      onPress={()=>setScreen('memberManager')}
      style={styles.accountLink}
    >
      <Ionicons name="people-outline" size={19} color={TEAL} />
      <Text style={styles.navigationSelected}>Member Manager</Text>
      <Ionicons name="chevron-forward" size={18} color={TEAL} />
    </TouchableOpacity>}
    {ownerFieldTestEnabled && ownerGolfPreview && (['VIP', 'Friends', 'Regular Membership'] as const).map(offer => (
      <TouchableOpacity
        key={offer}
        accessibilityRole="button"
        accessibilityHint="Opens the iPhone share menu"
        onPress={() => {
          if (golfOwnerId && memberId.current === golfOwnerId) shareMembershipRequest(offer);
        }}
        style={styles.accountLink}
      >
        <Ionicons name="share-outline" size={19} color={TEAL} />
        <Text style={styles.navigationSelected}>Share {offer} invitation</Text>
      </TouchableOpacity>
    ))}
  </View>);
  if (screen === 'notifications') return frame(<NotificationsSettingsScreen memberId={session?.user.id ?? null} onBack={() => setScreen('account')} />);
  if (screen === 'walk') return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="SoulWalk"><SoulWalkScreen key={session?.user.id??'signed-out'} onBack={() => setScreen('programs')} onOpenChallenges={()=>{setChallengeBack('walk');setScreen('challenges')}} /></ProgramBuildInfoLayer>;
  if (screen === 'fuel') return frame(<SoulFuelScreen key={`${session?.user.id ?? 'guest'}:${fuelReminderRevision}`} initialMeal={fuelReminderMeal} initialSection={fuelReminderRevision ? 'diary' : 'home'} memberId={session?.user.id ?? null} onBack={()=>navigate('home')} onOpenDashboard={()=>setScreen('dashboard')} />,'SoulFuel');
  if (screen === 'meditation') return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="Meditation" inlineHeader><MeditationScreen resolveAudio={resolveMemberMeditationAudio} key={session?.user.id??'signed-out'} memberId={session?.user.id??null} onBack={() => setScreen('programs')} /></ProgramBuildInfoLayer>;
  if (screen === 'taichi') return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="Tai Chi" inlineHeader><TaiChiScreen memberId={session?.user.id??null} onBack={() => setScreen('programs')} onSignIn={() => setScreen('account')} /></ProgramBuildInfoLayer>;
  if (screen === 'strength') return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="SoulStrength" inlineHeader><SoulStrengthScreen userId={session?.user.id ?? null} onBack={() => setScreen('programs')} /></ProgramBuildInfoLayer>;
  if (screen === 'stretching') return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="Stretching" inlineHeader><SoulStretchScreen key={session?.user.id ?? 'signed-out'} memberId={session?.user.id ?? null} onBack={() => setScreen('programs')} /></ProgramBuildInfoLayer>;
  if (screen === 'yogaDiscovery') return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="Yoga"><YogaDiscoveryScreen key={session?.user.id??'signed-out'} isSignedIn={signedInMember} onSignIn={() => setScreen('account')} onBack={() => setScreen('programs')} onOpenChairYoga={chairYogaMemberPlayback || chairYogaOwnerPreview ? workoutId=>{setChairYogaWorkoutId(workoutId);setScreen('chairYoga');} : undefined} /></ProgramBuildInfoLayer>;
  if (screen === 'yogaSelection') return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="Yoga"><YogaProgramSelectionScreen
    showChairYoga={chairYogaMemberPlayback || chairYogaOwnerPreview}
    onBack={() => setScreen('programs')}
    onSelectChairYoga={()=>{setChairYogaWorkoutId(undefined);setScreen('chairYoga');}}
    onSelectTraditionalYoga={() => Alert.alert('Traditional Yoga', 'The active Traditional Yoga route is maintained in the separate Yoga session. This isolated Chair Yoga preview does not replace or modify it.')}
  /></ProgramBuildInfoLayer>;
  if (screen === 'chairYoga' && (chairYogaMemberPlayback || chairYogaOwnerPreview) && session?.user.id) {
    return <ProgramBuildInfoLayer onHome={()=>navigate('home')} onBack={()=>setScreen('programs')} programName="Chair Yoga" inlineHeader><ChairYogaScreen key={session.user.id} memberId={chairYogaMemberPlayback?session.user.id:undefined} initialWorkoutId={chairYogaWorkoutId} onBack={()=>setScreen('yogaDiscovery')} /></ProgramBuildInfoLayer>;
  }
  if (screen === 'challenges') return frame(<ActivityChallengesScreen
    key={`${session?.user.id??'signed-out'}:${challengeInvite?.request??0}`}
    memberId={signedInMember?session?.user.id??null:null}
    initialInviteCode={challengeInvite?.code}
    onBack={closeChallenges}
    onSignIn={()=>setScreen('account')}
  />);
  if (screen === 'progress'||screen==='dashboard') return frame(<DashboardScreen key={session?.user.id ?? 'signed-out'} focusProgress={screen==='progress'} onOpenChallenges={()=>{setChallengeBack(screen);setScreen('challenges')}} onBack={() => setScreen('programs')} onOpenProgram={openProgram} onOpenSoulFuel={()=>setScreen('fuel')} onOpenAccount={() => setScreen('account')} userId={session?.user.id ?? null} email={session?.user.email ?? null} />);
  return frame(
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.container}
      >
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Soulanova Home" onPress={()=>navigate('home')} style={{ flex: 1, minWidth: 0 }}>
            <Text testID="soulanova-wordmark" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.brand}>✺ SOULANOVA</Text>
            <Text style={styles.tagline}>MOVE  •  BREATHE  •  THRIVE</Text>
          </TouchableOpacity>
          <View style={styles.headerActions}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Account" style={styles.profile} onPress={() => setScreen('account')}>
              <Ionicons name="person-outline" size={23} color={TEAL} />
            </TouchableOpacity>
            <PlatformBuildInfoButton programName="Soulanova" />
          </View>
        </View>

        <HomeHero key={session?.user.id??'signed-out'} userId={session?.user.id??null} onOpenDashboard={()=>setScreen('dashboard')} onOpenSoulFuel={()=>setScreen('fuel')}/>

        {appleMembershipEnabled&&(!signedInMember||memberAccess?.status==='inactive'&&memberAccess.memberId===session?.user.id)&&
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Join Soulanova" onPress={()=>setScreen('account')} style={styles.joinMembership}>
            <Ionicons name="sparkles-outline" size={20} color="white"/>
            <Text style={styles.joinMembershipText}>{signedInMember?'Choose a Soulanova membership':'Join Soulanova'}</Text>
            <Ionicons name="chevron-forward" size={20} color="white"/>
          </TouchableOpacity>}

        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Explore & Thrive</Text>
          <Text style={styles.sectionSub}>
            Find your movement. Discover your calm.
          </Text>
        </View>

        {programs.map(item => (
          <React.Fragment key={item.title}>
            <ProgramCard item={item} onOpen={openProgram} />
            {item.title==='SoulGolf'&&ownerFieldTestEnabled&&ownerGolfPreview&&session?.user.id&&<TouchableOpacity accessibilityRole="button" accessibilityLabel="SoulGolf local course snapshot diagnostics" onPress={openGolfSnapshotDiagnostics} style={{minHeight:44,justifyContent:'center',paddingHorizontal:12}}><Text style={{color:TEAL,fontSize:13,fontWeight:'700'}}>Development · Validate cached course</Text></TouchableOpacity>}
          </React.Fragment>
        ))}

        <TouchableOpacity
          style={styles.progressCard}
          onPress={() => setScreen('dashboard')}
        >
          <View style={styles.progressIcon}>
            <Ionicons name="stats-chart-outline" size={25} color={TEAL} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.progressTitle}>My Dashboard</Text>
            <Text style={styles.progressSub}>
              Your journey, milestones and achievements
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color={TEAL} />
        </TouchableOpacity>

        <Text style={styles.footer}>
          SOULANOVA WELLNESS{'\n'}
          Move with purpose. Live with balance.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  joinMembership:{minHeight:56,backgroundColor:TEAL,borderRadius:14,paddingHorizontal:16,paddingVertical:12,flexDirection:'row',alignItems:'center',gap:10,marginTop:14},
  joinMembershipText:{color:'white',fontSize:17,fontWeight:'800',flex:1},
  accountLink:{minHeight:48,paddingHorizontal:16,alignItems:'center',flexDirection:'row',gap:10,backgroundColor:'#FFFFFF',marginHorizontal:20,marginBottom:8,borderRadius:12},
  appFrame:{flex:1,backgroundColor:BG},screenContent:{flex:1},
  navigation:{backgroundColor:BG,borderTopWidth:1,borderTopColor:'#DDE8E1'},navigationRow:{flexDirection:'row'},
  navigationTab:{flex:1,minHeight:54,alignItems:'center',justifyContent:'center',gap:4},navigationLabel:{fontSize:11,color:'#74847A'},navigationSelected:{color:TEAL,fontWeight:'800'},
  safe: { flex: 1, backgroundColor: BG },
  container: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 45 },
  header: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 16, paddingTop: 8
  },
  brand: {
    color: TEAL, fontSize: 23, lineHeight: 32, fontWeight: '800', letterSpacing: 1.3, flexShrink: 1
  },
  tagline: {
    color: '#768C85', fontSize: 10, letterSpacing: 2, marginTop: 5
  },
  profile: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: '#E5F1EC', alignItems: 'center',
    justifyContent: 'center'
  },
  headerActions:{flexDirection:'row',alignItems:'center',gap:8},
  sectionHeading: { marginBottom: 18 },
  sectionTitle: { color: DARK, fontSize: 25, fontWeight: '800' },
  sectionSub: { color: '#788B85', fontSize: 14, marginTop: 5 },
  programCard: {
    borderRadius: 20, overflow: 'hidden',
    marginBottom: 16, backgroundColor: TEAL
  },
  programGradient: {
    minHeight: 196, justifyContent: 'flex-end', padding: 20
  },
  programTag: {
    color: '#C4EAE2', fontSize: 10,
    letterSpacing: 1.7, fontWeight: '700', marginBottom: 7
  },
  programRow: {
    flexDirection: 'row', alignItems: 'center'
  },
  programRowStacked: { flexDirection: 'column', alignItems: 'stretch' },
  programCopy: { flex: 1, minWidth: 0 },
  golfTitle: { fontFamily: editorialFont, fontSize: 32, lineHeight: 38, fontWeight: '500' },
  programTitle: {
    color: '#FFFFFF', fontSize: 27, fontWeight: '800'
  },
  programSubtitle: {
    color: '#E1EBE8', fontSize: 13, marginTop: 5
  },
  arrowCircle: {
    width: 37, height: 37, borderRadius: 19,
    backgroundColor: '#FFFFFF', alignItems: 'center',
    justifyContent: 'center', marginLeft: 12
  },
  arrowCircleStacked: { alignSelf: 'flex-end', marginLeft: 0, marginTop: 12 },
  progressCard: {
    flexDirection: 'row', alignItems: 'center',
    padding: 17, backgroundColor: '#E6F2EE',
    borderRadius: 18, marginTop: 8
  },
  progressIcon: {
    width: 47, height: 47, borderRadius: 14,
    backgroundColor: '#D4E8E1', justifyContent: 'center',
    alignItems: 'center', marginRight: 13
  },
  progressTitle: {
    color: DARK, fontSize: 16, fontWeight: '800'
  },
  progressSub: {
    color: '#68827A', fontSize: 12, marginTop: 5,
    lineHeight: 17
  },
  footer: {
    color: '#91A39D', textAlign: 'center',
    marginTop: 33, fontSize: 11,
    letterSpacing: 0.7, lineHeight: 20
  }
});
