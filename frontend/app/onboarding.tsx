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
import { api, saveSession } from '@/src/api';
import { registerForPushAsync } from '@/src/push';
import { colors, spacing, radius, typography } from '@/src/theme';

type Mode = 'hero' | 'signin' | 'signup' | 'invite';

export default function Onboarding() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('hero');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const goAfter = async (token: string, user: any, ws: any) => {
    await saveSession(token, user, ws);
    // Fire and forget push registration — never block UX
    registerForPushAsync();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace('/(tabs)');
  };

  const submit = async () => {
    setErr('');
    if (!email.trim() || !password) { setErr('Email and password required'); return; }
    if (mode !== 'signin' && !name.trim()) { setErr('Name required'); return; }
    if (mode === 'invite' && !inviteCode.trim()) { setErr('Invite code required'); return; }
    setBusy(true);
    try {
      if (mode === 'signin') {
        const r = await api.login({ email: email.trim(), password });
        await goAfter(r.token, r.user, r.workspace);
      } else if (mode === 'signup') {
        const r = await api.signup({ email: email.trim(), password, name: name.trim(), workspace_name: workspaceName.trim() || undefined });
        await goAfter(r.token, r.user, r.workspace);
      } else if (mode === 'invite') {
        const r = await api.redeem({ code: inviteCode.trim(), email: email.trim(), password, name: name.trim() });
        await goAfter(r.token, r.user, r.workspace);
      }
    } catch (e: any) {
      let msg = e?.message || 'Something went wrong';
      // Backend may return either {detail: "..."} or {detail: [{msg: "..."}]}
      const stripped = msg.replace(/^HTTP \d+:\s*/, '');
      try {
        const parsed = JSON.parse(stripped);
        if (typeof parsed?.detail === 'string') msg = parsed.detail;
        else if (Array.isArray(parsed?.detail)) msg = parsed.detail.map((d: any) => d.msg || '').filter(Boolean).join(' · ') || stripped;
        else msg = stripped;
      } catch { msg = stripped; }
      setErr(msg);
    } finally { setBusy(false); }
  };

  if (mode === 'hero') {
    return (
      <View style={styles.root} testID="onboarding-hero">
        <Image source="https://images.pexels.com/photos/30032207/pexels-photo-30032207.jpeg" style={StyleSheet.absoluteFillObject} contentFit="cover" transition={200} />
        <LinearGradient colors={['rgba(24,28,26,0.0)', 'rgba(24,28,26,0.65)', 'rgba(24,28,26,0.95)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFillObject} />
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
          <Text style={styles.heroSub}>Capture contacts at events, save context, and follow up on autopilot.</Text>

          <Pressable testID="onboarding-signup-btn" onPress={() => { Haptics.selectionAsync(); setMode('signup'); }} style={({ pressed }) => [styles.ctaPrimary, pressed && { opacity: 0.85 }]}>
            <Ionicons name="sparkles" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.ctaPrimaryText}>Create workspace</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
          </Pressable>
          <Pressable testID="onboarding-signin-btn" onPress={() => setMode('signin')} style={styles.ctaGhost}>
            <Text style={styles.ctaGhostText}>I already have an account</Text>
          </Pressable>
          <Pressable testID="onboarding-invite-btn" onPress={() => setMode('invite')} style={styles.ctaGhost}>
            <Text style={[styles.ctaGhostText, { fontSize: 13 }]}>Joining a team? Enter invite code</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const titles: Record<Exclude<Mode, 'hero'>, string> = {
    signin: 'Sign in', signup: 'Create your workspace', invite: 'Join with invite',
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.xxl }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => setMode('hero')} testID="back-to-hero" style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={[typography.h1, { marginTop: spacing.lg }]}>{titles[mode]}</Text>
        <Text style={[typography.body, { color: colors.onSurfaceSecondary, marginTop: spacing.sm }]}>
          {mode === 'signup' && 'You will be the manager of this new workspace.'}
          {mode === 'signin' && 'Welcome back. Pick up where you left off.'}
          {mode === 'invite' && 'Enter the code your manager shared with you.'}
        </Text>

        <View style={{ marginTop: spacing.xl }}>
          {mode === 'invite' && <Field label="Invite code" value={inviteCode} onChangeText={setInviteCode} placeholder="abc123_xyz" testID="invite-code-input" autoCapitalize="none" />}
          {mode !== 'signin' && <Field label="Full name" value={name} onChangeText={setName} placeholder="Aarav Mehta" testID="auth-name-input" />}
          {mode === 'signup' && <Field label="Workspace name (optional)" value={workspaceName} onChangeText={setWorkspaceName} placeholder="Acme Inc." testID="auth-workspace-input" />}
          <Field label="Work email" value={email} onChangeText={setEmail} placeholder="you@company.com" keyboardType="email-address" autoCapitalize="none" testID="auth-email-input" />
          <Field label="Password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry testID="auth-password-input" />
        </View>

        {!!err && <Text style={styles.errText} testID="auth-error">{err}</Text>}

        <Pressable testID="auth-submit-btn" onPress={submit} disabled={busy} style={({ pressed }) => [styles.ctaPrimary, { marginTop: spacing.xl }, pressed && { opacity: 0.85 }, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
            <>
              <Text style={styles.ctaPrimaryText}>
                {mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create workspace' : 'Join workspace'}
              </Text>
              <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
            </>
          )}
        </Pressable>

        {mode === 'signin' && (
          <Pressable testID="switch-to-signup" onPress={() => setMode('signup')} style={styles.switchBtn}>
            <Text style={styles.switchTxt}>Don&apos;t have an account? <Text style={{ color: colors.brandPrimary, fontWeight: '700' }}>Sign up</Text></Text>
          </Pressable>
        )}
        {mode === 'signup' && (
          <Pressable testID="switch-to-signin" onPress={() => setMode('signin')} style={styles.switchBtn}>
            <Text style={styles.switchTxt}>Have an account? <Text style={{ color: colors.brandPrimary, fontWeight: '700' }}>Sign in</Text></Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field(props: any) {
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text style={[typography.label, { marginBottom: spacing.sm }]}>{props.label}</Text>
      <TextInput {...props} placeholderTextColor={colors.onSurfaceTertiary} style={styles.input} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  heroContent: { flex: 1, paddingHorizontal: spacing.xl },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brandDot: { width: 28, height: 28, borderRadius: 8, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  brandText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 1 },
  pillBadge: { alignSelf: 'flex-start', flexDirection: 'row', gap: spacing.sm, backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.2)', borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, alignItems: 'center', marginBottom: spacing.lg },
  pillText: { color: '#E3ECE7', fontSize: 12, fontWeight: '600' },
  heroTitle: { color: '#fff', fontSize: 36, fontWeight: '600', lineHeight: 42 },
  heroSub: { color: 'rgba(255,255,255,0.78)', fontSize: 15, lineHeight: 22, marginTop: spacing.md, marginBottom: spacing.xl },
  ctaPrimary: { backgroundColor: colors.brandPrimary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingVertical: spacing.lg, borderRadius: radius.lg },
  ctaPrimaryText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: '600' },
  ctaGhost: { paddingVertical: spacing.md, alignItems: 'center', marginTop: spacing.sm },
  ctaGhostText: { color: '#fff', fontSize: 14, fontWeight: '500' },
  backBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md, fontSize: 15, color: colors.onSurface },
  errText: { color: colors.error, marginTop: spacing.md, fontSize: 13 },
  switchBtn: { paddingVertical: spacing.lg, alignItems: 'center' },
  switchTxt: { fontSize: 14, color: colors.onSurfaceSecondary },
});
