import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, Linking, Pressable, StyleSheet, Text, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {colors, typography} from './design/tokens';
import {
  loadAppleMembership, manageAppleMembership, purchaseAppleMembership, readAppleCheckout,
  restoreAppleMembership, type AppleMembershipView, type ApplePurchaseOption,
} from './appleMembership';

function Action({title, onPress, busy=false, secondary=false}: {
  title:string; onPress:()=>void; busy?:boolean; secondary?:boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled:busy}} disabled={busy} onPress={onPress}
    style={[styles.button,secondary&&styles.secondary,busy&&styles.disabled]}>
    <Text style={[styles.buttonText,secondary&&styles.secondaryText]}>{title}</Text>
  </Pressable>;
}

function LegalLink({label,url}:{label:string;url:string}) {
  return <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL(url).catch(()=>undefined)} style={styles.link}>
    <Text style={styles.linkText}>{label}</Text>
  </Pressable>;
}

export default function AppleMembershipPanel({memberId, onMembershipChanged, onContinue, onSupport, onBusyChange}: {
  memberId:string; onMembershipChanged:()=>void; onContinue:()=>void; onSupport?:()=>void; onBusyChange:(busy:boolean)=>void;
}) {
  const [view,setView]=useState<AppleMembershipView|null>(null);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [waiting,setWaiting]=useState(false);
  const live=useRef(true);
  const inFlight=useRef(false);

  const refresh=useCallback(async ()=>{
    if (!live.current||inFlight.current) return;
    inFlight.current=true;
    if(live.current)setLoading(true);
    try {
      const next=await loadAppleMembership(memberId);
      if (!live.current) return;
      setView(next);setWaiting(next.awaitingAccess);setNotice('');
      if(next.checkout.active)onMembershipChanged();
    } catch (error) {
      if(live.current){setView(null);setNotice(error instanceof Error?error.message:'Membership could not be loaded.');}
    } finally {inFlight.current=false;if(live.current)setLoading(false);}
  },[memberId,onMembershipChanged]);

  useEffect(()=>{
    live.current=true;
    void Promise.resolve().then(refresh);
    const subscription=AppState.addEventListener('change',state=>{if(state==='active')void refresh();});
    return ()=>{live.current=false;subscription.remove();onBusyChange(false);};
  },[refresh,onBusyChange]);

  useEffect(()=>{
    if(!waiting||view?.checkout.active)return;
    let active=true,checks=0;
    let timer: ReturnType<typeof setTimeout>;
    const check=async ()=>{
      if(!active||inFlight.current){if(active&&checks<15)timer=setTimeout(check,4000);return;}
      try{
        const checkout=await readAppleCheckout(memberId);
        if(!active)return;
        if(checkout.active){setWaiting(false);onMembershipChanged();void refresh();return;}
      }catch{/* Leave the pending state visible while the verified callback catches up. */}
      if(active&&++checks<15)timer=setTimeout(check,4000);
    };
    timer=setTimeout(check,3000);
    return ()=>{active=false;clearTimeout(timer);};
  },[memberId,waiting,view?.checkout.active,refresh,onMembershipChanged]);

  async function perform(action:'purchase'|'restore'|'manage',option?:ApplePurchaseOption) {
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);onBusyChange(true);setNotice('');
    let needsRefresh=false;
    try{
      if(action==='manage'){
        await manageAppleMembership(memberId);
        needsRefresh=true;
        return;
      }
      const outcome=action==='purchase'&&option?await purchaseAppleMembership(memberId,option):await restoreAppleMembership(memberId);
      if(!live.current)return;
      if(outcome==='pending') {setWaiting(true);setNotice('Waiting for Apple and Soulanova to confirm your membership.');}
      else if(outcome==='cancelled') {setNotice('Purchase cancelled.');needsRefresh=true;}
      else if(outcome==='nothing-to-restore')setNotice('No active Apple subscription was found for this account.');
      else {onMembershipChanged();needsRefresh=true;}
    }catch(error){
      if(live.current)setNotice(error instanceof Error?error.message:'Apple could not complete the request.');
      if(action==='purchase'){setWaiting(true);}
    }finally{
      inFlight.current=false;
      if(live.current){setBusy(false);onBusyChange(false);if(needsRefresh)void refresh();}
    }
  }

  const active=view?.checkout.active===true;
  const websiteOpen=view?.checkout.openCheckout==='stripe';
  return <View style={styles.card}>
    <View style={styles.header}>
      <Ionicons name={active?'checkmark-circle':'sparkles-outline'} color={colors.teal} size={25}/>
      <Text accessibilityRole="header" style={styles.title}>{active?'All Access is active':'Soulanova All Access'}</Text>
    </View>
    {active?<>
      <Text style={styles.body}>Your membership gives you access to Soulanova programs with this account.</Text>
      <Action title="Explore programs" onPress={onContinue} busy={busy}/>
      {view?.appleSubscription&&<Action title="Manage Apple subscription" secondary onPress={()=>void perform('manage')} busy={busy}/>}
    </>:<>
      <Text style={styles.body}>Golf, movement, nutrition, workouts, meditation and more in one membership.</Text>
      {view?.friendsWebsiteOffer&&<>
        <Text style={styles.note}>Your approved Friends &amp; Family rate is available through your Soulanova website account. The Apple plans below use standard App Store pricing.</Text>
        <Action title="Use my Friends & Family offer" secondary busy={busy||loading}
          onPress={()=>void Linking.openURL('https://www.soulanova.com/app?mode=signin#all-access').catch(()=>setNotice('Visit Soulanova.com and sign in with this account.'))}/>
      </>}
      {loading&&<ActivityIndicator color={colors.teal} accessibilityLabel="Loading membership plans"/>}
      {!loading&&websiteOpen&&<Text style={styles.note}>A website checkout is already open. Refresh membership after completing that checkout.</Text>}
      {waiting&&<Text accessibilityLiveRegion="polite" style={styles.note}>Your membership is awaiting confirmation. You can check your status or restore your Apple purchase.</Text>}
      {!loading&&!waiting&&!websiteOpen&&view?.options.map(option=>{
        const annual=option.planKey==='soulanova_annual';
        return <Pressable key={option.productId} accessibilityRole="button" accessibilityLabel={`Subscribe ${annual?'annually':'monthly'}, ${option.price} ${annual?'per year':'per month'}`} accessibilityState={{disabled:busy}}
          disabled={busy} onPress={()=>void perform('purchase',option)} style={[styles.plan,busy&&styles.disabled]}>
          <View style={styles.planText}><Text style={styles.planName}>{annual?'Annual membership':'Monthly membership'}</Text>
            <Text style={styles.body}>{annual?'Billed once a year':'Billed each month'}</Text></View>
          <View style={styles.planPrice}><Text style={styles.price}>{option.price}</Text><Text style={styles.caption}>{annual?'per year':'per month'}</Text></View>
          <Ionicons name="chevron-forward" color={colors.teal} size={19}/>
        </Pressable>;
      })}
      {!loading&&!waiting&&!websiteOpen&&(!view||!view.options.length)&&<Text style={styles.note}>Apple subscription plans are currently unavailable. Please refresh or contact Support.</Text>}
      {!!view?.options.length&&!waiting&&!websiteOpen&&<Text style={styles.caption}>Your Apple Account is charged when you confirm. Subscriptions renew automatically unless cancelled at least 24 hours before renewal. Manage or cancel in Apple Account settings.</Text>}
    </>}
    {!!notice&&<Text accessibilityLiveRegion="polite" style={styles.note}>{notice}</Text>}
    <Action title={busy?'Please wait…':'Restore Apple purchases'} secondary onPress={()=>void perform('restore')} busy={busy||loading}/>
    <Action title="Refresh membership" secondary onPress={()=>void refresh()} busy={busy||loading}/>
    {onSupport&&<Action title="Membership support" secondary onPress={onSupport} busy={busy}/>}
    <View style={styles.legal}>
      <LegalLink label="Terms of Service" url="https://www.soulanova.com/terms/"/>
      <LegalLink label="Apple Terms of Use" url="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"/>
      <LegalLink label="Privacy Policy" url="https://www.soulanova.com/privacy/"/>
    </View>
  </View>;
}

const styles=StyleSheet.create({
  card:{backgroundColor:colors.surface,borderColor:colors.line,borderWidth:1,borderRadius:20,padding:16,gap:12,marginBottom:18},
  header:{flexDirection:'row',alignItems:'center',gap:8},title:{...typography.section,color:colors.forest,flex:1,fontWeight:'700'},
  body:{...typography.body,color:colors.muted},caption:{...typography.caption,color:colors.muted},note:{...typography.body,color:colors.forest,backgroundColor:colors.mist,padding:10,borderRadius:10},
  plan:{minHeight:82,padding:12,gap:8,borderColor:colors.controlBorder,borderWidth:1,borderRadius:14,flexDirection:'row',alignItems:'center',flexWrap:'wrap'},
  planText:{flexGrow:1,flexBasis:120},planName:{...typography.action,color:colors.forest,fontSize:16},planPrice:{alignItems:'flex-end'},price:{fontSize:22,fontWeight:'800',color:colors.forest},
  button:{minHeight:48,padding:12,borderRadius:12,backgroundColor:colors.teal,justifyContent:'center',alignItems:'center'},buttonText:{...typography.action,color:'white',textAlign:'center'},
  secondary:{backgroundColor:colors.canvas,borderWidth:1,borderColor:colors.line},secondaryText:{color:colors.teal},disabled:{opacity:0.6},
  legal:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',columnGap:14,rowGap:4},link:{minHeight:44,justifyContent:'center'},linkText:{...typography.caption,color:colors.teal,textDecorationLine:'underline'},
});
