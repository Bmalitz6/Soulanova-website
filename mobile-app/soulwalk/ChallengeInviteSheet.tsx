import React, {useMemo, useRef, useState} from 'react';
import {Modal, Platform, SafeAreaView, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import {SvgXml} from 'react-native-svg';
import {captureRef} from 'react-native-view-shot';
import {colors} from '../design/tokens';
import {
  challengeInviteDates,
  challengeInviteGoal,
  challengeInviteMessage,
  challengeInviteQr,
  type ChallengeInviteDetails,
} from './challengeInvite';

type Props = {invite: ChallengeInviteDetails; onClose: () => void};

export function ChallengeInviteSheet({invite, onClose}: Props) {
  const card = useRef<React.ComponentRef<typeof View>>(null);
  const sharing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const qr = useMemo(() => challengeInviteQr(invite.code), [invite.code]);

  async function share(format: 'card' | 'link') {
    if (sharing.current) return;
    sharing.current = true;
    setBusy(true);
    setFeedback('');
    try {
      if (format === 'link') {
        await Share.share({message: challengeInviteMessage(invite)});
        return;
      }
      const shareImageWithText = Platform.OS === 'ios';
      if (!card.current || (!shareImageWithText && !await Sharing.isAvailableAsync())) {
        setFeedback('Choose Share link to send this invite as text.');
        return;
      }
      const uri = await captureRef(card.current, {format: 'png', result: 'tmpfile'});
      if (shareImageWithText) {
        await Share.share({message: challengeInviteMessage(invite), url: uri}, {subject: 'SoulWalk challenge invite'});
      } else {
        await Sharing.shareAsync(uri, {dialogTitle: 'Share challenge card', mimeType: 'image/png'});
      }
    } catch {
      setFeedback(format === 'card'
        ? 'Couldn’t share the image. Try again or choose Share link.'
        : 'Couldn’t open sharing. You can copy the invite code on the card.');
    } finally {
      sharing.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (!sharing.current) onClose();
  }

  return <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
    <SafeAreaView accessibilityViewIsModal style={styles.sheet}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>Share challenge</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close invite"
          disabled={busy} onPress={close} style={styles.close}>
          <Ionicons name="close" size={22} color={colors.forest}/>
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View ref={card} collapsable={false} style={styles.card}>
          <View style={styles.trophy}>
            <Ionicons name="trophy" size={34} color="#B9812A" accessible={false}/>
          </View>
          <Text style={styles.brand}>SOULANOVA · SOULWALK</Text>
          <Text style={styles.title}>{invite.title}</Text>
          <Text style={styles.details}>{invite.typeLabel} · {challengeInviteGoal(invite)}</Text>
          {invite.teamName && <Text style={styles.team}>Join team {invite.teamName}</Text>}
          <Text style={styles.details}>{challengeInviteDates(invite)}</Text>
          <View style={styles.codePanel}>
            <SvgXml xml={qr} width={140} height={140} accessible={false}/>
            <Text style={styles.joinLabel}>Scan to open Soulanova</Text>
            <Text style={styles.joinHelp}>Or enter this code in SoulWalk → Challenges</Text>
            <Text selectable style={styles.code}>{invite.code}</Text>
          </View>
        </View>
        {feedback !== '' && <Text accessibilityRole="alert" style={styles.feedback}>{feedback}</Text>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void share('card')}
          style={[styles.button, busy && styles.disabled]}>
          <Text style={styles.buttonText}>Share card</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void share('link')}
          style={[styles.button, styles.secondary, busy && styles.disabled]}>
          <Text style={styles.secondaryText}>Share link</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  sheet: {flex: 1, backgroundColor: colors.canvas},
  header: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 8},
  heading: {flexShrink: 1, color: colors.forest, fontSize: 21, fontWeight: '800'},
  close: {width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mist},
  content: {padding: 16, paddingBottom: 28, gap: 12, width: '100%', maxWidth: 520, alignSelf: 'center'},
  card: {alignItems: 'center', gap: 8, padding: 18, borderRadius: 22, borderWidth: 2,
    borderColor: '#C6A668', backgroundColor: colors.forest},
  trophy: {width: 62, height: 62, borderRadius: 31, backgroundColor: '#FFF0CE', alignItems: 'center', justifyContent: 'center'},
  brand: {color: '#EBD3A2', fontSize: 11, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center'},
  title: {color: '#FFFFFF', fontSize: 26, fontWeight: '800', textAlign: 'center'},
  details: {color: '#DFECE5', fontSize: 14, fontWeight: '600', textAlign: 'center'},
  team: {color: '#FFF0CE', fontSize: 16, fontWeight: '800', textAlign: 'center'},
  codePanel: {alignSelf: 'stretch', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 14,
    marginTop: 6, paddingHorizontal: 8, paddingBottom: 12, gap: 4},
  joinLabel: {color: colors.forest, fontSize: 14, fontWeight: '800', textAlign: 'center'},
  joinHelp: {color: colors.muted, fontSize: 12, textAlign: 'center'},
  code: {color: colors.ink, fontSize: 12, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums']},
  feedback: {color: colors.error, fontSize: 14},
  button: {minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.teal, padding: 10},
  buttonText: {color: '#FFFFFF', fontSize: 16, fontWeight: '800'},
  secondary: {backgroundColor: colors.mist},
  secondaryText: {color: colors.forest, fontSize: 15, fontWeight: '800'},
  disabled: {opacity: 0.55},
});
