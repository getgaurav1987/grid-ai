import { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

const today = new Date();
const days = Array.from({ length: 7 }).map((_, i) => {
  const d = new Date(today); d.setDate(today.getDate() + i - 1); return d;
});

export default function Calendar() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [notes, setNotes] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [transcript, setTranscript] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setNotes(await api.listVoiceNotes()); } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const add = async () => {
    if (!title.trim() || !transcript.trim()) { Alert.alert('Add title and note text'); return; }
    setBusy(true);
    try {
      await api.createVoiceNote({ title, transcript, duration_sec: Math.max(10, transcript.length / 5) });
      setTitle(''); setTranscript(''); load();
    } catch (e: any) { Alert.alert('Error', e?.message); } finally { setBusy(false); }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.surface }}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + spacing.xxxl }}
      keyboardShouldPersistTaps="handled"
      testID="calendar-screen"
    >
      <View style={styles.header}>
        <Pressable testID="calendar-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>Calendar & Notes</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.daysRow}>
        {days.map((d, i) => {
          const isToday = d.toDateString() === today.toDateString();
          return (
            <View key={i} style={[styles.dayChip, isToday && styles.dayChipActive]} testID={`day-${i}`}>
              <Text style={[styles.dayDow, isToday && { color: '#fff' }]}>{d.toLocaleDateString(undefined, { weekday: 'short' })}</Text>
              <Text style={[styles.dayNum, isToday && { color: '#fff' }]}>{d.getDate()}</Text>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.recorderCard}>
        <View style={styles.recordingPulse}><Ionicons name="mic" size={28} color="#fff" /></View>
        <Text style={styles.recorderTitle}>Add a voice note</Text>
        <Text style={styles.recorderSub}>{`Drop quick context after a meeting — we'll pin it to your contact.`}</Text>
        <TextInput testID="note-title" value={title} onChangeText={setTitle} placeholder="Note title (e.g. Met Aarav at lunch)" placeholderTextColor={colors.onSurfaceTertiary} style={styles.input} />
        <TextInput testID="note-text" value={transcript} onChangeText={setTranscript} placeholder="Talked about Series A round, intro to John next week…" placeholderTextColor={colors.onSurfaceTertiary} multiline style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]} />
        <Pressable testID="note-save" onPress={add} disabled={busy} style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.85 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="checkmark" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '600' }}>Save note</Text>
            </>
          )}
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Recent notes</Text>
      {notes.length === 0 ? (
        <Text style={{ paddingHorizontal: spacing.xl, color: colors.onSurfaceSecondary }}>No notes yet.</Text>
      ) : (
        <View style={{ gap: spacing.md, paddingHorizontal: spacing.xl }}>
          {notes.map((n) => (
            <View key={n.id} style={styles.noteCard} testID={`note-${n.id}`}>
              <View style={styles.noteIcon}><Ionicons name="document-text" size={18} color={colors.brandPrimary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.noteTitle}>{n.title}</Text>
                <Text style={styles.noteText} numberOfLines={2}>{n.transcript}</Text>
                <Text style={styles.noteMeta}>{new Date(n.created_at).toLocaleDateString()} · {Math.round(n.duration_sec)}s</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' },
  title: { ...typography.h2 },
  daysRow: { paddingHorizontal: spacing.xl, gap: spacing.sm, paddingVertical: spacing.sm },
  dayChip: { width: 56, paddingVertical: spacing.md, alignItems: 'center', backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, flexShrink: 0 },
  dayChipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  dayDow: { fontSize: 11, color: colors.onSurfaceSecondary, fontWeight: '600' },
  dayNum: { fontSize: 18, fontWeight: '700', color: colors.onSurface, marginTop: 2 },
  recorderCard: { backgroundColor: colors.brandTertiary, marginHorizontal: spacing.xl, marginTop: spacing.lg, padding: spacing.xl, borderRadius: radius.lg, alignItems: 'center', gap: spacing.sm },
  recordingPulse: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  recorderTitle: { ...typography.h3, color: colors.onBrandTertiary, marginTop: spacing.sm },
  recorderSub: { fontSize: 13, color: colors.onBrandTertiary, textAlign: 'center' },
  input: { width: '100%', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radius.md, fontSize: 14, color: colors.onSurface, marginTop: spacing.sm },
  saveBtn: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandPrimary, paddingVertical: spacing.md, paddingHorizontal: spacing.xl, borderRadius: radius.lg, marginTop: spacing.md, alignSelf: 'stretch' },
  sectionTitle: { ...typography.h3, marginTop: spacing.xl, marginBottom: spacing.md, paddingHorizontal: spacing.xl },
  noteCard: { flexDirection: 'row', gap: spacing.md, backgroundColor: colors.surfaceSecondary, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  noteIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  noteTitle: { ...typography.h3, fontSize: 15 },
  noteText: { ...typography.body, color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 },
  noteMeta: { ...typography.caption, marginTop: spacing.xs },
});
