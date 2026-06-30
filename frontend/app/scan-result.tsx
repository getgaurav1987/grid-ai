import { useState } from 'react';
import {
  View, Text, TextInput, ScrollView, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, Alert, Image as RNImage, ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function ScanResult() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{
    name: string; title: string; company: string; email: string; phones: string;
    address: string; website: string; linkedin: string; image_b64: string;
  }>();

  let phonesInit: string[] = [];
  try { phonesInit = JSON.parse(String(p.phones || '[]')); } catch {}

  const [name, setName] = useState(String(p.name || ''));
  const [title, setTitle] = useState(String(p.title || ''));
  const [company, setCompany] = useState(String(p.company || ''));
  const [email, setEmail] = useState(String(p.email || ''));
  const [phone, setPhone] = useState((phonesInit[0] || '') as string);
  const [phone2, setPhone2] = useState((phonesInit[1] || '') as string);
  const [address, setAddress] = useState(String(p.address || ''));
  const [website, setWebsite] = useState(String(p.website || ''));
  const [linkedin, setLinkedin] = useState(String(p.linkedin || ''));
  const [event, setEvent] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (createFollowup: boolean) => {
    if (!name.trim()) { Alert.alert('Name required', 'Please enter a name to save.'); return; }
    setBusy(true);
    try {
      const phones = [phone, phone2].map((s) => s.trim()).filter(Boolean);
      const c = await api.createContact({
        name: name.trim(), title, company, email, phones, address, website, linkedin, event,
        image_b64: String(p.image_b64 || '') || undefined,
      });
      if (createFollowup) {
        await api.createFollowup(c.id, 1, 'whatsapp');
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace({ pathname: '/contact/[id]', params: { id: c.id } });
    } catch (e: any) {
      Alert.alert('Save failed', e?.message || 'Try again.');
    } finally { setBusy(false); }
  };

  const imgUri = p.image_b64 ? `data:image/jpeg;base64,${p.image_b64}` : null;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="scan-result-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>Verify details</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl + 80 }} keyboardShouldPersistTaps="handled">
        {imgUri && (
          <View style={styles.cardImg}>
            <RNImage source={{ uri: imgUri }} style={styles.cardImgInner} />
          </View>
        )}

        <View style={styles.aiBadge}>
          <Ionicons name="sparkles" size={14} color={colors.brandPrimary} />
          <Text style={styles.aiBadgeTxt}>AI-extracted · review before saving</Text>
        </View>

        <View style={styles.form}>
          <Field label="Name" value={name} onChangeText={setName} testID="scan-field-name" />
          <Field label="Title" value={title} onChangeText={setTitle} testID="scan-field-title" />
          <Field label="Company" value={company} onChangeText={setCompany} testID="scan-field-company" />
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" testID="scan-field-email" />
          <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" testID="scan-field-phone" />
          {!!phone2 && <Field label="Phone (2)" value={phone2} onChangeText={setPhone2} keyboardType="phone-pad" testID="scan-field-phone2" />}
          <Field label="Address" value={address} onChangeText={setAddress} multiline testID="scan-field-address" />
          <Field label="Website" value={website} onChangeText={setWebsite} testID="scan-field-website" />
          <Field label="LinkedIn" value={linkedin} onChangeText={setLinkedin} testID="scan-field-linkedin" />
          <Field label="Met at" value={event} onChangeText={setEvent} placeholder="e.g. Web Summit, Lisbon" testID="scan-field-event" />
        </View>
      </ScrollView>

      <View style={[styles.stickyCta, { paddingBottom: insets.bottom + spacing.md }]}>
        <Pressable testID="scan-save-only-btn" onPress={() => save(false)} disabled={busy} style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.85 }]}>
          <Text style={styles.secondaryBtnTxt}>Save</Text>
        </Pressable>
        <Pressable testID="scan-save-followup-btn" onPress={() => save(true)} disabled={busy} style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="logo-whatsapp" size={18} color="#fff" />
              <Text style={styles.primaryBtnTxt}>Save + Follow up</Text>
            </>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Field({ label, testID, multiline, ...props }: any) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={typography.label}>{label}</Text>
      <TextInput
        testID={testID}
        {...props}
        multiline={multiline}
        placeholderTextColor={colors.onSurfaceTertiary}
        style={[styles.input, multiline && { minHeight: 64, textAlignVertical: 'top' }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h3 },
  cardImg: { marginHorizontal: spacing.xl, height: 160, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceSecondary },
  cardImgInner: { width: '100%', height: '100%', resizeMode: 'cover' },
  aiBadge: { flexDirection: 'row', alignSelf: 'flex-start', gap: 6, marginHorizontal: spacing.xl, marginTop: spacing.md, backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, alignItems: 'center' },
  aiBadgeTxt: { color: colors.brandPrimary, fontSize: 12, fontWeight: '600' },
  form: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.xs },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radius.md, fontSize: 15, color: colors.onSurface, marginTop: spacing.xs },
  stickyCta: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.xl, paddingTop: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  secondaryBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandTertiary, paddingVertical: spacing.md, borderRadius: radius.lg },
  secondaryBtnTxt: { color: colors.brandPrimary, fontWeight: '600' },
  primaryBtn: { flex: 1.4, flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandPrimary, paddingVertical: spacing.md, borderRadius: radius.lg },
  primaryBtnTxt: { color: '#fff', fontWeight: '600' },
});
