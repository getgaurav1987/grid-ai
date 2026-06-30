import { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clearUser, getStoredUser, UserProfile } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function Profile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState<UserProfile | null>(null);

  useFocusEffect(useCallback(() => {
    getStoredUser().then(setUser);
  }, []));

  const logout = async () => {
    Alert.alert('Sign out', 'You will need to set up again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out', style: 'destructive', onPress: async () => {
          await clearUser();
          router.replace('/onboarding');
        },
      },
    ]);
  };

  const features = [
    { icon: 'logo-google', label: 'Auto Google contact saving' },
    { icon: 'document-text-outline', label: 'Smart Note-Taking' },
    { icon: 'shield-checkmark-outline', label: 'Voice-Powered Calendar' },
    { icon: 'globe-outline', label: 'Auto Email Campaign' },
    { icon: 'logo-whatsapp', label: 'Auto WhatsApp Campaign' },
    { icon: 'language-outline', label: 'Auto Translation' },
    { icon: 'copy-outline', label: 'Front & Back Scanning' },
    { icon: 'people-outline', label: 'Unlimited Contacts' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="profile-screen">
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.md, paddingBottom: spacing.xxxl }}>
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarTxt}>{(user?.name?.[0] || 'U').toUpperCase()}</Text>
          </View>
          <Text style={styles.name}>{user?.name || 'User'}</Text>
          {!!user?.email && <Text style={styles.email}>{user.email}</Text>}
          {!!user?.company && <Text style={styles.email}>{user.company}</Text>}
        </View>

        <View style={styles.planCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.planLabel}>Current plan</Text>
            <Text style={styles.planValue}>{user?.plan || 'Free'}</Text>
          </View>
          <View style={styles.creditsBox}>
            <Text style={styles.creditsValue}>{user?.credits ?? 25}</Text>
            <Text style={styles.creditsLabel}>scan credits</Text>
          </View>
        </View>

        <Pressable testID="profile-upgrade-btn" style={styles.upgradeBtn} onPress={() => Alert.alert('Upgrade', 'Pro plan coming soon — unlimited scans, priority AI, team workspaces.')}>
          <Ionicons name="rocket-outline" size={18} color="#fff" />
          <Text style={styles.upgradeBtnTxt}>Upgrade to Pro</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Powerful features</Text>
        <View style={styles.featureGrid}>
          {features.map((f) => (
            <View key={f.label} style={styles.featureCard} testID={`feature-card-${f.label}`}>
              <View style={styles.featureIcon}>
                <Ionicons name={f.icon as any} size={20} color={colors.brandPrimary} />
              </View>
              <Text style={styles.featureLabel}>{f.label}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Account</Text>
        <View style={styles.list}>
          <Row icon="settings-outline" label="Preferences" testID="profile-prefs" />
          <Row icon="help-circle-outline" label="Help & Support" testID="profile-help" />
          <Row icon="shield-checkmark-outline" label="Privacy & Security" testID="profile-privacy" />
          <Pressable testID="profile-logout-btn" onPress={logout} style={styles.row}>
            <View style={[styles.rowIcon, { backgroundColor: '#FBE9E7' }]}>
              <Ionicons name="log-out-outline" size={18} color={colors.error} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.error }]}>Sign out</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

function Row({ icon, label, testID }: any) {
  return (
    <Pressable testID={testID} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceSecondary }]}>
      <View style={styles.rowIcon}><Ionicons name={icon} size={18} color={colors.brandPrimary} /></View>
      <Text style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.xl, gap: spacing.sm },
  avatar: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  avatarTxt: { color: '#fff', fontSize: 32, fontWeight: '700' },
  name: { ...typography.h2 },
  email: { ...typography.caption, color: colors.onSurfaceSecondary },
  planCard: { flexDirection: 'row', marginHorizontal: spacing.xl, marginTop: spacing.xl, backgroundColor: colors.brandTertiary, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md, alignItems: 'center' },
  planLabel: { fontSize: 11, color: colors.onBrandTertiary, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' },
  planValue: { fontSize: 20, color: colors.onBrandTertiary, fontWeight: '700', marginTop: 2 },
  creditsBox: { alignItems: 'flex-end' },
  creditsValue: { fontSize: 28, fontWeight: '700', color: colors.brandPrimary },
  creditsLabel: { fontSize: 11, color: colors.onSurfaceSecondary },
  upgradeBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm, backgroundColor: colors.brandPrimary, marginHorizontal: spacing.xl, marginTop: spacing.md, paddingVertical: spacing.md, borderRadius: radius.lg },
  upgradeBtnTxt: { color: '#fff', fontWeight: '600' },
  sectionTitle: { ...typography.h3, marginTop: spacing.xl, marginHorizontal: spacing.xl, marginBottom: spacing.md },
  featureGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.xl, gap: spacing.md },
  featureCard: { width: '47%', backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, alignItems: 'center', gap: spacing.sm },
  featureIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  featureLabel: { fontSize: 12, color: colors.onSurface, fontWeight: '600', textAlign: 'center' },
  list: { marginHorizontal: spacing.xl, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomColor: colors.divider, borderBottomWidth: 1 },
  rowIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { flex: 1, fontSize: 14, color: colors.onSurface, fontWeight: '500' },
});
