import { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Alert, Linking, Image as RNImage,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function ContactDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [c, setC] = useState<any>(null);
  const [followups, setFollowups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<string>('');

  const load = useCallback(async () => {
    try {
      const [contact, allFu] = await Promise.all([api.getContact(String(id)), api.listFollowups()]);
      setC(contact);
      setFollowups(allFu.filter((f: any) => f.contact_id === String(id)));
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not load contact');
    } finally { setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const addFollowup = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try { await api.createFollowup(String(id), 1, 'whatsapp'); load(); } catch {}
  };

  const suggest = async () => {
    setSuggesting(true);
    try {
      const r = await api.suggestMessage(String(id), 'friendly');
      setSuggestion(r.message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      Alert.alert('AI error', e?.message || 'Could not generate');
    } finally { setSuggesting(false); }
  };

  const remove = () => {
    Alert.alert('Delete contact', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await api.deleteContact(String(id)); router.back(); } },
    ]);
  };

  if (loading) {
    return <View style={[styles.center, { flex: 1, backgroundColor: colors.surface }]}><ActivityIndicator color={colors.brandPrimary} /></View>;
  }
  if (!c) return null;

  const initials = (c.name || '?').split(/\s+/).slice(0, 2).map((s: string) => s[0]?.toUpperCase()).join('');
  const cover = c.image_b64 ? `data:image/jpeg;base64,${c.image_b64}` : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="contact-detail-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={styles.cover}>
          {cover ? (
            <RNImage source={{ uri: cover }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
          ) : (
            <LinearGradient colors={[colors.brandPrimary, colors.brandSecondary]} style={StyleSheet.absoluteFillObject} />
          )}
          <LinearGradient
            colors={['rgba(24,28,26,0)', 'rgba(24,28,26,0.8)']}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={[styles.coverTop, { paddingTop: insets.top + spacing.sm }]}>
            <Pressable testID="contact-back" onPress={() => router.back()} style={styles.coverIconBtn}>
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </Pressable>
            <Pressable testID="contact-delete" onPress={remove} style={styles.coverIconBtn}>
              <Ionicons name="trash-outline" size={20} color="#fff" />
            </Pressable>
          </View>
        </View>

        <View style={styles.profile}>
          <View style={styles.avatar}><Text style={styles.avatarTxt}>{initials || '?'}</Text></View>
          <Text style={styles.name}>{c.name}</Text>
          {!!c.title && <Text style={styles.title}>{c.title}{c.company ? ` · ${c.company}` : ''}</Text>}
          {!!c.event && (
            <View style={styles.eventPill}><Ionicons name="location" size={12} color={colors.brandPrimary} /><Text style={styles.eventPillTxt}>Met at {c.event}</Text></View>
          )}
        </View>

        <View style={styles.quickActions}>
          {!!c.email && (
            <QuickAction icon="mail" label="Email" testID="qa-email" onPress={() => Linking.openURL(`mailto:${c.email}`)} />
          )}
          {!!(c.phones?.[0]) && (
            <>
              <QuickAction icon="call" label="Call" testID="qa-call" onPress={() => Linking.openURL(`tel:${c.phones[0]}`)} />
              <QuickAction icon="logo-whatsapp" label="WhatsApp" testID="qa-whatsapp" onPress={() => Linking.openURL(`https://wa.me/${c.phones[0].replace(/[^0-9]/g, '')}`)} />
            </>
          )}
          <QuickAction icon="add-circle" label="Follow-up" testID="qa-followup" onPress={addFollowup} />
        </View>

        <Section title="Contact info">
          {!!c.email && <InfoRow icon="mail-outline" label={c.email} testID="info-email" />}
          {c.phones?.map((p: string, i: number) => (
            <InfoRow key={i} icon="call-outline" label={p} testID={`info-phone-${i}`} />
          ))}
          {!!c.website && <InfoRow icon="globe-outline" label={c.website} testID="info-website" />}
          {!!c.linkedin && <InfoRow icon="logo-linkedin" label={c.linkedin} testID="info-linkedin" />}
          {!!c.address && <InfoRow icon="location-outline" label={c.address} testID="info-address" multiline />}
        </Section>

        <Section title="AI follow-up suggestion">
          {suggestion ? (
            <View style={styles.suggestionBox} testID="suggestion-box">
              <Text style={styles.suggestionTxt}>{suggestion}</Text>
              <Pressable
                testID="suggestion-send-btn"
                onPress={() => c.phones?.[0] && Linking.openURL(`https://wa.me/${c.phones[0].replace(/[^0-9]/g, '')}?text=${encodeURIComponent(suggestion)}`)}
                style={styles.suggestionSend}
              >
                <Ionicons name="logo-whatsapp" size={16} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '600' }}>Send on WhatsApp</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable testID="suggestion-generate" onPress={suggest} style={styles.suggestBtn}>
              {suggesting ? <ActivityIndicator color={colors.brandPrimary} /> : (
                <>
                  <Ionicons name="sparkles" size={16} color={colors.brandPrimary} />
                  <Text style={{ color: colors.brandPrimary, fontWeight: '600' }}>Generate with AI</Text>
                </>
              )}
            </Pressable>
          )}
        </Section>

        <Section title={`Follow-ups (${followups.length})`}>
          {followups.length === 0 ? (
            <Text style={{ color: colors.onSurfaceSecondary, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>No follow-ups yet.</Text>
          ) : followups.map((f) => (
            <View key={f.id} style={styles.fuRow}>
              <Ionicons name={f.status === 'done' ? 'checkmark-circle' : 'time-outline'} size={18} color={f.status === 'done' ? colors.success : colors.warning} />
              <Text style={{ flex: 1, color: colors.onSurface }}>{new Date(f.due_at).toLocaleString()}</Text>
              <Text style={{ color: colors.onSurfaceSecondary, fontSize: 12 }}>{f.channel}</Text>
            </View>
          ))}
        </Section>
      </ScrollView>
    </View>
  );
}

function QuickAction({ icon, label, onPress, testID }: any) {
  return (
    <Pressable testID={testID} onPress={onPress} style={({ pressed }) => [styles.qa, pressed && { opacity: 0.85 }]}>
      <View style={styles.qaIcon}><Ionicons name={icon} size={20} color={colors.brandPrimary} /></View>
      <Text style={styles.qaLabel}>{label}</Text>
    </Pressable>
  );
}

function Section({ title, children }: any) {
  return (
    <View style={{ marginTop: spacing.lg }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function InfoRow({ icon, label, testID, multiline }: any) {
  return (
    <View style={styles.infoRow} testID={testID}>
      <Ionicons name={icon} size={18} color={colors.brandPrimary} />
      <Text style={[styles.infoLabel, multiline && { flex: 1 }]} numberOfLines={multiline ? 4 : 1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  cover: { height: 180, position: 'relative' },
  coverTop: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg },
  coverIconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },
  profile: { alignItems: 'center', marginTop: -36, paddingHorizontal: spacing.xl, gap: spacing.xs },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surface, borderWidth: 3, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  avatarTxt: { fontSize: 24, fontWeight: '700', color: colors.brandPrimary },
  name: { ...typography.h2, marginTop: spacing.sm },
  title: { ...typography.body, color: colors.onSurfaceSecondary },
  eventPill: { flexDirection: 'row', gap: 4, alignItems: 'center', backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.pill, marginTop: spacing.sm },
  eventPillTxt: { color: colors.brandPrimary, fontSize: 12, fontWeight: '600' },
  quickActions: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, marginTop: spacing.lg },
  qa: { alignItems: 'center', gap: 4 },
  qaIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  qaLabel: { fontSize: 11, color: colors.onSurfaceSecondary, fontWeight: '600' },
  sectionTitle: { ...typography.label, paddingHorizontal: spacing.xl, marginBottom: spacing.sm, textTransform: 'uppercase', letterSpacing: 0.5 },
  sectionBody: { marginHorizontal: spacing.xl, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomColor: colors.divider, borderBottomWidth: 1 },
  infoLabel: { fontSize: 14, color: colors.onSurface, flexShrink: 1 },
  suggestBtn: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.lg, paddingHorizontal: spacing.lg },
  suggestionBox: { padding: spacing.lg, gap: spacing.md },
  suggestionTxt: { fontSize: 14, lineHeight: 20, color: colors.onSurface },
  suggestionSend: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: '#25D366', paddingVertical: spacing.md, borderRadius: radius.md },
  fuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomColor: colors.divider, borderBottomWidth: 1 },
});
