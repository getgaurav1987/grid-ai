import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioRecorder, RecordingPresets, useAudioRecorderState, AudioModule } from 'expo-audio';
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
  const [transcribing, setTranscribing] = useState(false);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);

  const load = useCallback(async () => {
    try { setNotes(await api.listVoiceNotes()); } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    (async () => {
      try {
        const status = await AudioModule.requestRecordingPermissionsAsync();
        if (!status.granted) {
          // Don't block — user can still type
        }
      } catch {}
    })();
  }, []);

  const startRec = async () => {
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone access', 'Please enable microphone in Settings to record voice notes.');
        return;
      }
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (e: any) {
      Alert.alert('Recording error', e?.message || 'Could not start');
    }
  };

  const stopRec = async () => {
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) return;
      setTranscribing(true);
      const r = await api.transcribeAudio(uri, 'audio/m4a');
      setTranscript((prev) => (prev ? prev + ' ' + r.text : r.text));
      if (!title.trim()) {
        // first line as title
        setTitle((r.text || '').split('.')[0].slice(0, 60) || 'Voice note');
      }
    } catch (e: any) {
      Alert.alert('Transcription failed', e?.message || 'Try again');
    } finally { setTranscribing(false); }
  };

  const add = async () => {
    if (!title.trim() || !transcript.trim()) { Alert.alert('Add title and note text'); return; }
    setBusy(true);
    try {
      await api.createVoiceNote({
        title, transcript,
        duration_sec: Math.max(10, Math.round(transcript.length / 5)),
      });
      setTitle(''); setTranscript(''); load();
    } catch (e: any) { Alert.alert('Error', e?.message); } finally { setBusy(false); }
  };

  const parseAppt = async () => {
    if (!transcript.trim()) { Alert.alert('Need transcript', 'Record or type something first.'); return; }
    setParsing(true);
    try {
      const r = await api.parseAppointment(transcript);
      if (r.has_appointment) {
        Alert.alert('Appointment created', `${r.appointment.title}\n${new Date(r.appointment.start_at).toLocaleString()}\n${r.appointment.location || ''}`);
        load();
      } else {
        Alert.alert('No date detected', 'Could not find a date/time in this note. Try saying "meet Aarav on Tuesday at 3pm in Bangalore".');
      }
    } catch (e: any) { Alert.alert('Parse failed', e?.message || ''); }
    finally { setParsing(false); }
  };

  const isRecording = recorderState.isRecording;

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
        <Pressable
          testID="record-toggle"
          onPress={isRecording ? stopRec : startRec}
          style={[styles.recordingPulse, isRecording && styles.recordingPulseActive]}
        >
          <Ionicons name={isRecording ? 'stop' : 'mic'} size={28} color="#fff" />
        </Pressable>
        {isRecording ? (
          <Text style={styles.recorderTitle}>Recording… tap to stop</Text>
        ) : transcribing ? (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <ActivityIndicator color={colors.brandPrimary} />
            <Text style={styles.recorderTitle}>Transcribing with Whisper…</Text>
          </View>
        ) : (
          <Text style={styles.recorderTitle}>Tap to record</Text>
        )}
        <Text style={styles.recorderSub}>{`Voice notes are transcribed by AI and saved with your meeting context.`}</Text>

        <TextInput testID="note-title" value={title} onChangeText={setTitle} placeholder="Note title (e.g. Met Aarav at lunch)" placeholderTextColor={colors.onSurfaceTertiary} style={styles.input} />
        <TextInput testID="note-text" value={transcript} onChangeText={setTranscript} placeholder="Recorded transcript will appear here. You can also type." placeholderTextColor={colors.onSurfaceTertiary} multiline style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]} />
        <Pressable testID="note-save" onPress={add} disabled={busy || transcribing} style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.85 }, (busy || transcribing) && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="checkmark" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '600' }}>Save note</Text>
            </>
          )}
        </Pressable>
        <Pressable testID="parse-appointment" onPress={parseAppt} disabled={parsing || !transcript.trim()} style={({ pressed }) => [styles.parseBtn, pressed && { opacity: 0.85 }, (parsing || !transcript.trim()) && { opacity: 0.5 }]}>
          {parsing ? <ActivityIndicator color={colors.brandPrimary} /> : (
            <>
              <Ionicons name="calendar" size={16} color={colors.brandPrimary} />
              <Text style={styles.parseBtnTxt}>Extract appointment from this note</Text>
            </>
          )}
        </Pressable>
      </View>

      {appointments.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Upcoming appointments</Text>
          <View style={{ gap: spacing.md, paddingHorizontal: spacing.xl }}>
            {appointments.map((a) => (
              <View key={a.id} style={styles.apptCard} testID={`appt-${a.id}`}>
                <View style={styles.apptIcon}><Ionicons name="calendar-clear" size={18} color={colors.brandPrimary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.apptTitle}>{a.title}</Text>
                  <Text style={styles.apptTime}>{new Date(a.start_at).toLocaleString()}</Text>
                  {!!a.location && <Text style={styles.apptLoc}>{a.location}</Text>}
                </View>
                {a.source === 'voice' && (
                  <View style={styles.voiceTag}><Ionicons name="mic" size={10} color="#fff" /></View>
                )}
              </View>
            ))}
          </View>
        </>
      )}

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
                <Text style={styles.noteText} numberOfLines={3}>{n.transcript}</Text>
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
  recordingPulse: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  recordingPulseActive: { backgroundColor: colors.error },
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
  parseBtn: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, paddingVertical: spacing.md, paddingHorizontal: spacing.xl, borderRadius: radius.lg, marginTop: spacing.sm, alignSelf: 'stretch', borderWidth: 1, borderColor: colors.border },
  parseBtnTxt: { color: colors.brandPrimary, fontWeight: '600', fontSize: 13 },
  apptCard: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', backgroundColor: colors.brandTertiary, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  apptIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  apptTitle: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  apptTime: { fontSize: 12, color: colors.brandPrimary, fontWeight: '600', marginTop: 2 },
  apptLoc: { fontSize: 12, color: colors.onSurfaceSecondary, marginTop: 2 },
  voiceTag: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
});
