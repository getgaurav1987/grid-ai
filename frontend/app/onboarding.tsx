import { useState } from 'react';
import {
  View, Text, TextInput, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { api, saveUser } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function Onboarding() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<0 | 1>(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const onStart = async () => {
    if (!name.trim()) { setErr('Please enter your name'); return; }
    setBusy(true); setErr('');
    try {
      const u = await api.createUser({
        name: name.trim(), email: email.trim() || undefined, company: company.trim() || undefined,
      });
      await saveUser(u);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace('/(tabs)');
    } catch (e: any) {
      setErr(e?.message || 'Something went wrong');
    } finally { setBusy(false); }
  };

  if (step === 0) {
    return (
      <View style={styles.root} testID="onboarding-hero">
        <Image
          source="https://images.pexels.com/photos/30032207/pexels-photo-30032207.jpeg"
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          transition={200}
        />
        <LinearGradient
          colors={['rgba(24,28,26,0.0)', 'rgba(24,28,26,0.65)', 'rgba(24,28,26,0.95)']}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[styles.heroContent, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}>
          <View style={styles.brandRow}>
            <View style={styles.brandDot}><Ionicons name="git-network" size={16} color="#fff" /></View>
            <Text style={styles.brandText}>GRID AI</Text>
          </View>

          <View style={{ flex: 1 }} />

          <View style={styles.pillBadge}>
            <Ionicons name="sparkles" size={14} color={colors.brandTertiary} />
            <Text style={styles.pillText}>AI-Powered Networking Assistant</Text>
          </View>

          <Text style={styles.heroTitle}>
            Your AI that remembers{'\n'}
            <Text style={{ color: '#A8D4BC' }}>people, conversations</Text>
            {'\n'}and <Text style={{ color: '#A8D4BC' }}>follow-ups</Text>
          </Text>
          <Text style={styles.heroSub}>
            Capture contacts at events, save context, and get nudged to follow up —
            automatically on WhatsApp.
          </Text>

          <Pressable
            testID="onboarding-start-btn"
            onPress={() => { Haptics.selectionAsync(); setStep(1); }}
            style={({ pressed }) => [styles.ctaPrimary, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="sparkles" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.ctaPrimaryText}>Start with GRID AI</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
          </Pressable>

          <View style={styles.bulletsRow}>
            <View style={styles.bullet}><View style={styles.bulletDot} /><Text style={styles.bulletText}>No app downloads</Text></View>
            <View style={styles.bullet}><View style={styles.bulletDot} /><Text style={styles.bulletText}>Instant Processing</Text></View>
          </View>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: colors.surface }}
    >
      <ScrollView
        contentContainerStyle={{ padding: spacing.xl, paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.xxl }}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable onPress={() => setStep(0)} testID="onboarding-back" style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={[typography.h1, { marginTop: spacing.lg }]}>Set up your profile</Text>
        <Text style={[typography.body, { color: colors.onSurfaceSecondary, marginTop: spacing.sm }]}>
          {`We'll personalize your follow-ups and signature.`}
        </Text>

        <View style={{ marginTop: spacing.xl }}>
          <Field label="Full name" value={name} onChangeText={setName} placeholder="Aarav Mehta" testID="onboarding-name-input" />
          <Field label="Work email" value={email} onChangeText={setEmail} placeholder="aarav@company.com" keyboardType="email-address" testID="onboarding-email-input" />
          <Field label="Company (optional)" value={company} onChangeText={setCompany} placeholder="Acme Inc." testID="onboarding-company-input" />
        </View>

        {!!err && <Text style={styles.errText} testID="onboarding-error">{err}</Text>}

        <Pressable
          testID="onboarding-submit-btn"
          onPress={onStart}
          disabled={busy}
          style={({ pressed }) => [styles.ctaPrimary, { marginTop: spacing.xl }, pressed && { opacity: 0.85 }, busy && { opacity: 0.6 }]}
        >
          {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
            <>
              <Text style={styles.ctaPrimaryText}>Create my workspace</Text>
              <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
            </>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field(props: any) {
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text style={[typography.label, { marginBottom: spacing.sm }]}>{props.label}</Text>
      <TextInput
        {...props}
        placeholderTextColor={colors.onSurfaceTertiary}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  heroContent: { flex: 1, paddingHorizontal: spacing.xl },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brandDot: {
    width: 28, height: 28, borderRadius: 8, backgroundColor: colors.brandPrimary,
    alignItems: 'center', justifyContent: 'center',
  },
  brandText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 1 },
  pillBadge: {
    alignSelf: 'flex-start', flexDirection: 'row', gap: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.2)', borderWidth: 1,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill,
    alignItems: 'center', marginBottom: spacing.lg,
  },
  pillText: { color: '#E3ECE7', fontSize: 12, fontWeight: '600' },
  heroTitle: { color: '#fff', fontSize: 38, fontWeight: '600', lineHeight: 44 },
  heroSub: {
    color: 'rgba(255,255,255,0.78)', fontSize: 15, lineHeight: 22,
    marginTop: spacing.lg, marginBottom: spacing.xl,
  },
  ctaPrimary: {
    backgroundColor: colors.brandPrimary, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: spacing.md,
    paddingVertical: spacing.lg, borderRadius: radius.lg,
  },
  ctaPrimaryText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: '600' },
  bulletsRow: { flexDirection: 'row', gap: spacing.xl, marginTop: spacing.lg, justifyContent: 'center' },
  bullet: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bulletDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#A8D4BC' },
  bulletText: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' },
  input: {
    backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md,
    fontSize: 15, color: colors.onSurface,
  },
  errText: { color: colors.error, marginTop: spacing.md, fontSize: 13 },
});
