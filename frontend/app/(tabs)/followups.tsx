import { useCallback, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

const dueLabel = (iso: string) => {
  const due = new Date(iso).getTime();
  const diff = due - Date.now();
  if (diff < 0) return { text: 'Overdue', tone: 'err' as const };
  const hrs = Math.round(diff / 36e5);
  if (hrs < 24) return { text: `Due in ${hrs}h`, tone: 'warn' as const };
  return { text: `Due in ${Math.round(hrs / 24)}d`, tone: 'ok' as const };
};

export default function Followups() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'pending' | 'done'>('pending');

  const load = useCallback(async () => {
    try { setItems(await api.listFollowups(tab)); } catch {}
    finally { setLoading(false); }
  }, [tab]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const markDone = async (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try { await api.markDone(id); load(); } catch {}
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }} testID="followups-screen">
      <View style={styles.header}>
        <Text style={styles.title}>Follow-ups</Text>
        <Pressable testID="followups-demo-btn" onPress={() => router.push('/whatsapp-demo')} style={styles.demoBtn}>
          <Ionicons name="logo-whatsapp" size={16} color="#fff" />
          <Text style={styles.demoBtnTxt}>Demo</Text>
        </Pressable>
      </View>

      <View style={styles.tabs}>
        {(['pending', 'done'] as const).map((t) => (
          <Pressable
            key={t}
            testID={`followup-tab-${t}`}
            onPress={() => { setTab(t); setLoading(true); }}
            style={[styles.tabBtn, tab === t && styles.tabBtnActive]}
          >
            <Text style={[styles.tabTxt, tab === t && styles.tabTxtActive]}>{t === 'pending' ? 'Pending' : 'Completed'}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brandPrimary} /></View>
      ) : items.length === 0 ? (
        <View style={styles.empty} testID="followups-empty">
          <View style={styles.emptyIcon}><Ionicons name="checkmark-done" size={32} color={colors.brandPrimary} /></View>
          <Text style={styles.emptyTitle}>All caught up!</Text>
          <Text style={styles.emptySub}>You have no {tab} follow-ups.</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => it.id}
          contentContainerStyle={{ padding: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          renderItem={({ item }) => {
            const d = dueLabel(item.due_at);
            const tone = d.tone === 'err' ? colors.error : d.tone === 'warn' ? colors.warning : colors.success;
            return (
              <Pressable
                testID={`followup-card-${item.id}`}
                onPress={() => router.push({ pathname: '/contact/[id]', params: { id: item.contact_id } })}
                style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.contact_name}</Text>
                  {!!item.contact_company && <Text style={styles.cardCompany}>{item.contact_company}</Text>}
                  <View style={styles.cardMeta}>
                    <View style={[styles.dot, { backgroundColor: tone }]} />
                    <Text style={[styles.cardMetaTxt, { color: tone }]}>{tab === 'done' ? 'Completed' : d.text}</Text>
                    <Text style={styles.dotSep}>·</Text>
                    <Ionicons name={item.channel === 'whatsapp' ? 'logo-whatsapp' : 'mail-outline'} size={13} color={colors.onSurfaceSecondary} />
                    <Text style={styles.cardMetaTxt}>{item.channel}</Text>
                  </View>
                </View>
                {tab === 'pending' && (
                  <Pressable
                    testID={`followup-done-${item.id}`}
                    onPress={() => markDone(item.id)}
                    style={styles.doneBtn}
                  >
                    <Ionicons name="checkmark" size={20} color={colors.brandPrimary} />
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  title: { ...typography.h1 },
  demoBtn: { flexDirection: 'row', gap: 6, backgroundColor: '#25D366', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, alignItems: 'center' },
  demoBtnTxt: { color: '#fff', fontSize: 12, fontWeight: '600' },
  tabs: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xl, marginBottom: spacing.md },
  tabBtn: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tabBtnActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  tabTxt: { color: colors.onSurfaceSecondary, fontWeight: '600', fontSize: 13 },
  tabTxtActive: { color: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { ...typography.h3 },
  emptySub: { ...typography.body, color: colors.onSurfaceSecondary, textAlign: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg, gap: spacing.md, borderWidth: 1, borderColor: colors.border },
  cardName: { ...typography.h3, fontSize: 16 },
  cardCompany: { ...typography.caption, marginTop: 2 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotSep: { color: colors.onSurfaceTertiary, marginHorizontal: 2 },
  cardMetaTxt: { fontSize: 12, color: colors.onSurfaceSecondary, fontWeight: '500' },
  doneBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
});
