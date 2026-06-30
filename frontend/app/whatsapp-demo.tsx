import { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Image as RNImage } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, radius } from '@/src/theme';

// MOCKED in-app WhatsApp demo chat — replicates gridai.in screenshot showing
// how a user sends a business card and the AI bot replies with extracted contact.

type Msg = { id: string; from: 'me' | 'bot'; kind: 'text' | 'image' | 'contact'; body?: string; img?: string; contact?: any };

const SCRIPT: Msg[] = [
  { id: '1', from: 'me', kind: 'image', img: 'https://images.pexels.com/photos/5706015/pexels-photo-5706015.jpeg' },
  { id: '2', from: 'bot', kind: 'text', body: 'Got it! Analyzing your card…' },
  {
    id: '3', from: 'bot', kind: 'contact',
    contact: {
      name: 'B. Srujana', title: 'Founder',
      email: 'info@mulpuriexim.com', address: 'Flat no-402, 5th floor, Korrapati Enclave, Rajendra Nagar 2nd Lane, GUNTUR - 522006',
      phones: ['+91 98414 02900', '+91 86886 55053'],
    },
  },
  { id: '4', from: 'bot', kind: 'text', body: 'You have 16 scan credits left. Add credits to increase limit.' },
];

export default function WhatsAppDemo() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    let cancelled = false;
    const timers: any[] = [];
    setMsgs([]);
    let i = 0;
    const tick = () => {
      if (cancelled) return;
      if (i >= SCRIPT.length) return;
      const next = SCRIPT[i];
      i += 1;
      if (!next) return;
      setMsgs((m) => [...m, next]);
      timers.push(setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60));
      timers.push(setTimeout(tick, 1100));
    };
    timers.push(setTimeout(tick, 500));
    return () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
    };
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#0B141A' }} testID="whatsapp-demo-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="wa-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </Pressable>
        <View style={styles.botAvatar}>
          <Ionicons name="git-network" size={16} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.botName}>Networking Assistant</Text>
          <Text style={styles.botSub}>Grid AI · online</Text>
        </View>
        <View style={styles.mockedTag}>
          <Text style={styles.mockedTagTxt}>MOCKED</Text>
        </View>
      </View>

      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xxxl }}>
        {msgs.map((m) => (
          <View key={m.id} style={[styles.bubbleWrap, m.from === 'me' ? styles.right : styles.left]}>
            <View style={[styles.bubble, m.from === 'me' ? styles.bubbleMe : styles.bubbleBot]}>
              {m.kind === 'image' && (
                <RNImage source={{ uri: m.img }} style={styles.imgMsg} />
              )}
              {m.kind === 'text' && <Text style={styles.msgTxt}>{m.body}</Text>}
              {m.kind === 'contact' && m.contact && (
                <View style={{ gap: 4 }}>
                  <Text style={styles.contactLabel}>Name: <Text style={styles.contactVal}>{m.contact.name}</Text></Text>
                  <Text style={styles.contactLabel}>Title: <Text style={styles.contactVal}>{m.contact.title}</Text></Text>
                  <Text style={styles.contactLabel}>Email: <Text style={styles.contactLink}>{m.contact.email}</Text></Text>
                  <Text style={styles.contactLabel}>Address: <Text style={styles.contactVal}>{m.contact.address}</Text></Text>
                  {m.contact.phones.map((p: string, i: number) => (
                    <Text key={i} style={styles.contactLabel}>Contact: <Text style={styles.contactLink}>{p}</Text></Text>
                  ))}
                  <View style={styles.btnRow}>
                    <Pressable style={styles.greenBtn} testID="wa-scan-another">
                      <Ionicons name="arrow-undo" size={14} color="#25D366" />
                      <Text style={styles.greenBtnTxt}>Scan a Business Card</Text>
                    </Pressable>
                    <Pressable style={styles.greenBtn} testID="wa-buy-credits">
                      <Ionicons name="arrow-undo" size={14} color="#25D366" />
                      <Text style={styles.greenBtnTxt}>Buy Credits</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
            <Text style={styles.time}>{m.from === 'me' ? '18:31' : '18:32'}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={[styles.inputBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        <View style={styles.inputFake}>
          <Ionicons name="happy-outline" size={20} color="#8696A0" />
          <Text style={styles.inputPlaceholder}>Message</Text>
          <Ionicons name="attach" size={20} color="#8696A0" />
          <Ionicons name="camera" size={20} color="#8696A0" />
        </View>
        <Pressable testID="wa-mic-btn" style={styles.micBtn} onPress={() => router.replace('/(tabs)/scan')}>
          <Ionicons name="scan" size={20} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.md, backgroundColor: '#1F2C33' },
  iconBtn: { padding: 4 },
  botAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  botName: { color: '#fff', fontWeight: '600' },
  botSub: { color: '#8696A0', fontSize: 11 },
  mockedTag: { backgroundColor: colors.warning, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  mockedTagTxt: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  bubbleWrap: { maxWidth: '85%', gap: 2 },
  left: { alignSelf: 'flex-start' },
  right: { alignSelf: 'flex-end' },
  bubble: { padding: spacing.md, borderRadius: 12 },
  bubbleMe: { backgroundColor: '#005C4B' },
  bubbleBot: { backgroundColor: '#1F2C33' },
  msgTxt: { color: '#E9EDEF', fontSize: 14, lineHeight: 20 },
  imgMsg: { width: 220, height: 140, borderRadius: 8 },
  contactLabel: { color: '#E9EDEF', fontSize: 13, lineHeight: 19 },
  contactVal: { color: '#E9EDEF', fontWeight: '600' },
  contactLink: { color: '#53BDEB', textDecorationLine: 'underline' },
  btnRow: { gap: 6, marginTop: 8, borderTopColor: '#2A3942', borderTopWidth: 1, paddingTop: 8 },
  greenBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  greenBtnTxt: { color: '#25D366', fontWeight: '600', fontSize: 13 },
  time: { color: '#8696A0', fontSize: 10, alignSelf: 'flex-end', marginRight: spacing.sm },
  inputBar: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm, backgroundColor: '#0B141A' },
  inputFake: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: '#1F2C33', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill },
  inputPlaceholder: { flex: 1, color: '#8696A0' },
  micBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#25D366', alignItems: 'center', justifyContent: 'center' },
});
