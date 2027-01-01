import React, {useState} from 'react';
import {Modal, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {colors} from './design/tokens';
import {SoulFuelNutritionLesson} from './soulfuel/SoulFuelNutritionLesson';

const topics = [
  {title:'SoulGolf', steps:[
    'Open SoulGolf, choose Courses, and find a course by name or with Near Me. Pick a tee and tap Start round.',
    'Enter your strokes and putts from the hole view. Use GPS distances, maps, and flyovers where available.',
    'After you start a round, open SoulGolf on your paired Apple Watch. Review scorecards in Rounds and manage clubs in My Golf Bag.',
  ]},
  {title:'SoulWalk', steps:[
    'Open SoulWalk and choose Outdoor Walk, Outdoor Run or Indoor Run. Allow location to record an outdoor route and elevation. For an indoor run, use Watch distance or enter the treadmill reading when you finish.',
    'Review mile splits, heart rate and time in zones. Read your health app to load available VO₂ max readings. On Apple Watch, swipe between metrics, controls and music.',
    'Open Workout Audio on Apple Watch to choose spoken mile splits and music autoplay for each workout type. Enable Music access in SoulWalk on the paired iPhone to resume queued Apple Music.',
    'Open Challenges from SoulWalk or Progress and tap New challenge. Choose Personal goal for an individual target, or Team goal for one shared steps, miles, or workouts target. Miles come from saved SoulWalk walks and runs.',
    'After creating a Compete, Team goal, or Team vs. Team challenge, tap Share invite. On iPhone, Share card sends the trophy image with a join link. Choose Share link to send the link and code as text. For Team vs. Team, share the invite for the team they should join.',
    'Tap the invite link or scan the QR code to open the join form with the code filled in. You can also enter it under Challenges → Join with a code. Sign in to Soulanova, enter your display name, and tap Join challenge. For a step challenge, tap Sync steps to update your total.',
  ]},
  {title:'SoulStrength', steps:[
    'Choose a guided workout based on your time, experience, and the equipment you have.',
    'Follow the movement demonstrations and use the rest controls between sets.',
  ]},
  {title:'SoulFuel', steps:[
    'Open Recipes to browse by meal type. Tap Cook With What? and enter the ingredients you have to see recipe matches and what else you’ll need.',
    'In Meal Planning, set your macro goals, choose the days and meals to plan, and add foods to include or avoid. Swap a meal and review the updated daily totals.',
    'Open Shopping list to review and edit your combined ingredients. Save or share the list using the available actions.',
    'Use Food Diary to log meals. Search for food, scan a barcode, or review a meal photo estimate before saving.',
  ]},
  {title:'Tai Chi', steps:[
    'Start with a Foundations class or choose an individual movement.',
    'Follow the instructor, pause to practice a movement, and continue when you feel ready.',
  ]},
  {title:'Yoga', steps:[
    'Open Yoga to see the available program and session options.',
    'Follow the movement and breathing cues at your own pace.',
  ]},
  {title:'Stretching', steps:[
    'Choose a mobility routine for the area you want to work on, such as shoulders, hips, or legs.',
    'Use a short routine on its own or after another workout.',
  ]},
  {title:'Meditation', steps:[
    'Pick a guided session. Use the player to adjust the voice and ocean ambience.',
    'Pause or stop whenever you need to.',
  ]},
  {title:'Account & Progress', steps:[
    'Open Account to manage your membership, notifications, and support options.',
    'Open Progress for the activity available to your account. In My Dashboard you can manage supported health connections and personal goals.',
  ]},
] as const;

export function SoulanovaTutorialButton({nutritionOnly = false}: {nutritionOnly?: boolean} = {}) {
  const [visible, setVisible] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const close = () => setVisible(false);
  return <>
    <TouchableOpacity accessibilityRole="button" style={styles.trigger} onPress={() => setVisible(true)}>
      <Ionicons name="book-outline" size={17} color={colors.teal}/>
      <Text style={styles.actionText}>{nutritionOnly ? 'Calories and macros tutorial' : 'Tutorial'}</Text>
    </TouchableOpacity>
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={styles.page} accessibilityViewIsModal>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{nutritionOnly ? 'SoulFuel tutorial' : 'Soulanova tutorial'}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close tutorial" onPress={close} style={styles.close}>
            <Text style={styles.actionText}>Done</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {nutritionOnly ? <SoulFuelNutritionLesson/> : topics.map(topic => {
            const open = expanded === topic.title;
            return <View key={topic.title} style={styles.card}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{expanded:open}}
                onPress={() => setExpanded(open ? null : topic.title)}
                style={styles.topic}
              >
                <Text style={styles.topicTitle}>{topic.title}</Text>
                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.teal}/>
              </TouchableOpacity>
              {open && <View style={styles.steps}>
                {topic.steps.map((step,index) => <Text key={step} style={styles.step}>{index+1}. {step}</Text>)}
                {topic.title === 'SoulFuel' && <SoulFuelNutritionLesson/>}
              </View>}
            </View>;
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  trigger:{alignSelf:'flex-end', minHeight:44, paddingHorizontal:12, marginBottom:8, gap:7, flexDirection:'row', alignItems:'center', backgroundColor:colors.mist, borderRadius:12},
  page:{flex:1, backgroundColor:colors.canvas},
  header:{flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:12, paddingHorizontal:18, paddingVertical:8},
  title:{flex:1, color:colors.forest, fontSize:22, fontWeight:'800'},
  close:{minHeight:44, padding:10, justifyContent:'center'},
  actionText:{color:colors.teal, fontWeight:'800', fontSize:14},
  content:{paddingHorizontal:18, paddingBottom:28, gap:8},
  card:{backgroundColor:colors.surface, borderWidth:1, borderColor:colors.line, borderRadius:14},
  topic:{minHeight:48, flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:10, paddingHorizontal:14, paddingVertical:8},
  topicTitle:{flex:1, color:colors.forest, fontWeight:'800', fontSize:16},
  steps:{gap:7, paddingHorizontal:14, paddingBottom:13},
  step:{color:colors.muted, fontSize:15, lineHeight:22},
});
