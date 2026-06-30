import { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, getStoredSession } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState({ contacts: 0, pending_followups: 0, completed_followups: 0, campaigns: 0 });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const s = await getStoredSession();
    setUser(s?.user || null);
    try { setStats(await api.stats()); } catch {}
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const features = [
    { icon: 'mail-outline', label: 'Auto Email', sub: 'Campaigns', route: '/campaigns' as const, badge: undefined },
    { icon: 'chatbubbles-outline', label: 'WhatsApp Demo', sub: 'See it in action', route: '/whatsapp-demo' as const, badge: 'LIVE' },
    { icon: 'calendar-outline', label: 'Voice Calendar', sub: 'Notes & meetings', route: '/calendar' as const, badge: undefined },
    { icon: 'language-outline', label: 'Auto Translation', sub: 'Multi-lingual', route: '/(tabs)/contacts' as const, badge: undefined },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }} testID="home-screen">
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Hello, {user?.name?.split(' ')[0] || 'there'}</Text>
          <Text style={styles.subGreeting}>{`Let's grow your network today.`}</Text>
        </View>
        <Pressable testID="home-profile-btn" onPress={() => router.push('/(tabs)/profile')} style={styles.avatar}>
          <Text style={styles.avatarTxt}>{(user?.name?.[0] || 'U').toUpperCase()}</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.xl, paddingBottom: spacing.xxxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
      >
        {/* Hero CTA card */}
        <Pressable
          testID="home-scan-cta"
          onPress={() => router.push('/(tabs)/scan')}
          style={({ pressed }) => [styles.heroCard, pressed && { opacity: 0.92 }]}
        >
          <View style={styles.heroBadge}>
            <Ionicons name="sparkles" size={12} color={colors.brandTertiary} />
            <Text style={styles.heroBadgeTxt}>AI Scanner</Text>
          </View>
          <Text style={styles.heroTitle}>Scan a business card</Text>
          <Text style={styles.heroSub}>
            {`Snap a photo. We'll extract name, email, phone, company — instantly.`}
          </Text>
          <View style={styles.heroCtaRow}>
            <Text style={styles.heroCtaTxt}>Open Scanner</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
          </View>
        </Pressable>

        {/* Stats */}
        <View style={styles.statsRow}>
          <Stat label="Contacts" value={stats.contacts} icon="people" testID="stat-contacts" />
          <Stat label="Pending" value={stats.pending_followups} icon="time" tone="warn" testID="stat-pending" />
          <Stat label="Done" value={stats.completed_followups} icon="checkmark-circle" tone="ok" testID="stat-done" />
        </View>

        {/* Quick actions */}
        <Text style={styles.sectionTitle}>Powerful features</Text>
        <View style={styles.grid}>
          {features.map((f) => (
            <Pressable
              key={f.label}
              testID={`feature-${f.label.toLowerCase().replace(/\s+/g, '-')}`}
              style={({ pressed }) => [styles.featureCard, pressed && { opacity: 0.9 }]}
              onPress={() => router.push(f.route)}
            >
              {f.badge && <View style={styles.newBadge}><Text style={styles.newBadgeTxt}>{f.badge}</Text></View>}
              <View style={styles.featureIconWrap}>
                <Ionicons name={f.icon as any} size={22} color={colors.brandPrimary} />
              </View>
              <Text style={styles.featureLabel}>{f.label}</Text>
              <Text style={styles.featureSub}>{f.sub}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, icon, tone, testID }: { label: string; value: number; icon: any; tone?: 'warn' | 'ok'; testID?: string }) {
  const color = tone === 'warn' ? colors.warning : tone === 'ok' ? colors.success : colors.brandPrimary;
  return (
    <View style={styles.stat} testID={testID}>
      <View style={[styles.statIcon, { backgroundColor: color + '1A' }]}>
        <Ionicons name={icon} size={16} color={color} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.xl, paddingVertical: spacing.lg,
  },
  greeting: { fontSize: 22, fontWeight: '600', color: colors.onSurface },
  subGreeting: { fontSize: 13, color: colors.onSurfaceSecondary, marginTop: 2 },
  avatar: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: colors.brandPrimary,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarTxt: { color: '#fff', fontWeight: '700' },
  heroCard: {
    backgroundColor: colors.brandPrimary, borderRadius: radius.lg,
    padding: spacing.xl, gap: spacing.sm, overflow: 'hidden',
  },
  heroBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)', alignSelf: 'flex-start',
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill,
  },
  heroBadgeTxt: { color: colors.brandTertiary, fontSize: 11, fontWeight: '600' },
  heroTitle: { color: '#fff', fontSize: 22, fontWeight: '600', marginTop: spacing.sm },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: 13, lineHeight: 19 },
  heroCtaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  heroCtaTxt: { color: '#fff', fontWeight: '600' },
  statsRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
  stat: {
    flex: 1, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md,
    padding: spacing.md, alignItems: 'flex-start', gap: 2,
  },
  statIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  statValue: { fontSize: 20, fontWeight: '700', color: colors.onSurface },
  statLabel: { fontSize: 11, color: colors.onSurfaceSecondary },
  sectionTitle: { ...typography.h3, marginTop: spacing.xl, marginBottom: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  featureCard: {
    width: '47.5%', backgroundColor: colors.surfaceSecondary, borderRadius: radius.md,
    padding: spacing.lg, borderWidth: 1, borderColor: colors.border,
  },
  featureIconWrap: {
    width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.brandTertiary,
    alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md,
  },
  featureLabel: { fontSize: 14, fontWeight: '600', color: colors.onSurface },
  featureSub: { fontSize: 12, color: colors.onSurfaceSecondary, marginTop: 2 },
  newBadge: {
    position: 'absolute', top: 10, right: 10, backgroundColor: colors.brandPrimary,
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill,
  },
  newBadgeTxt: { color: '#fff', fontSize: 10, fontWeight: '700' },
});
