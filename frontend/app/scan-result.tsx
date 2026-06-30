import { useState } from 'react';
import {
  View, Text, TextInput, ScrollView, Pressable, StyleSheet,
  KeyboardAvoidingView, Platform, Alert, Image as RNImage, ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function ScanResult() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const p = useLocalSearchParams<{
    name: string; title: string; company: string; email: string; phones: string;
    address: string; website: string; linkedin: string; image_b64: string;
    detected_language: string; lead_status_suggestion: string; match_payload: string;
  }>();

  let phonesInit: string[] = [];
  try { phonesInit = JSON.parse(String(p.phones || '[]')); } catch {}
  let matchInit: any = null;
  try { matchInit = p.match_payload ? JSON.parse(String(p.match_payload)) : null; } catch {}
  void matchInit;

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
  const [imgFront] = useState(String(p.image_b64 || ''));
  const [imgBack, setImgBack] = useState('');
  const [detectedLang] = useState(String(p.detected_language || ''));
  const [busy, setBusy] = useState(false);
  const [scanningBack, setScanningBack] = useState(false);

  const merge = (a: string, b: string) => (a && a.trim() ? a : b);

  const scanBack = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Camera access', 'Please enable camera in Settings.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        base64: true, quality: 0.7, mediaTypes: ImagePicker.MediaTypeOptions.Images,
      });
      if (res.canceled || !res.assets?.[0]?.base64) return;
      const b64 = res.assets[0].base64!;
      setImgBack(b64);
      setScanningBack(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const r = await api.scanCard(b64);
      // merge: prefer existing non-empty front values; fill in blanks from back
      setName((v) => merge(v, r.name));
      setTitle((v) => merge(v, r.title));
      setCompany((v) => merge(v, r.company));
      setEmail((v) => merge(v, r.email));
      setAddress((v) => merge(v, r.address));
      setWebsite((v) => merge(v, r.website));
      setLinkedin((v) => merge(v, r.linkedin));
      setPhone((v) => merge(v, r.phones[0] || ''));
      setPhone2((v) => merge(v, r.phones[1] || ''));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      Alert.alert('Back scan failed', e?.message || 'Try again');
    } finally { setScanningBack(false); }
  };

  const save = async (createFollowup: boolean) => {
    if (!name.trim()) { Alert.alert('Name required', 'Please enter a name to save.'); return; }
    setBusy(true);
    try {
      const phones = [phone, phone2].map((s) => s.trim()).filter(Boolean);
      const payload = {
        name: name.trim(), title, company, email, phones, address, website, linkedin, event,
        image_b64: imgFront || undefined,
        image_back_b64: imgBack || undefined,
        original_lang: detectedLang || undefined,
        lead_status: leadStatus,
      };
      let c: any;
      if (match?.is_match && match?.contact_id) {
        c = await api.merge(match.contact_id, payload, true);
      } else {
        c = await api.createContact(payload);
      }
      if (createFollowup) {
        await api.createFollowup(c.id, 1, 'whatsapp');
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace({ pathname: '/contact/[id]', params: { id: c.id } });
    } catch (e: any) {
      Alert.alert('Save failed', e?.message || 'Try again.');
    } finally { setBusy(false); }
  };

  const imgFrontUri = imgFront ? `data:image/jpeg;base64,${imgFront}` : null;
  const imgBackUri = imgBack ? `data:image/jpeg;base64,${imgBack}` : null;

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
        <View style={styles.cardImagesRow}>
          {imgFrontUri && (
            <View style={styles.cardImgWrap}>
              <RNImage source={{ uri: imgFrontUri }} style={styles.cardImg} />
              <Text style={styles.cardSideLabel}>Front</Text>
            </View>
          )}
          {imgBackUri ? (
            <View style={styles.cardImgWrap}>
              <RNImage source={{ uri: imgBackUri }} style={styles.cardImg} />
              <Text style={styles.cardSideLabel}>Back</Text>
            </View>
          ) : (
            <Pressable testID="scan-add-back-btn" onPress={scanBack} style={[styles.cardImgWrap, styles.addBack]}>
              {scanningBack ? <ActivityIndicator color={colors.brandPrimary} /> : (
                <>
                  <Ionicons name="add-circle-outline" size={28} color={colors.brandPrimary} />
                  <Text style={styles.addBackTxt}>Scan back</Text>
                </>
              )}
            </Pressable>
          )}
        </View>

        <View style={styles.aiBadgeRow}>
          <View style={styles.aiBadge}>
            <Ionicons name="sparkles" size={14} color={colors.brandPrimary} />
            <Text style={styles.aiBadgeTxt}>AI-extracted · review before saving</Text>
          </View>
          {!!detectedLang && (
            <View style={[styles.aiBadge, { backgroundColor: '#FEF3C7' }]} testID="lang-detected">
              <Ionicons name="language" size={14} color={colors.warning} />
              <Text style={[styles.aiBadgeTxt, { color: colors.warning }]}>{detectedLang.toUpperCase()}</Text>
            </View>
          )}
        </View>

        {match?.is_match && (
          <View style={styles.matchCard} testID="dedup-match-card">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Ionicons name="git-merge" size={18} color={colors.brandPrimary} />
              <Text style={styles.matchTitle}>We think this is the same person</Text>
            </View>
            <Text style={styles.matchReason} numberOfLines={3}>{match.reason || 'Existing contact detected with matching identifiers.'}</Text>
            {Object.keys(match.changes || {}).length > 0 && (
              <View style={styles.changesBox}>
                <Text style={styles.changesTitle}>Changes we&apos;ll apply:</Text>
                {Object.entries(match.changes).map(([k, v]) => (
                  <Text key={k} style={styles.changesRow}>• {k}: <Text style={{ color: colors.brandPrimary, fontWeight: '600' }}>{String(v)}</Text></Text>
                ))}
              </View>
            )}
            <Text style={styles.matchHint}>Saving will merge into the existing record. Tap a field to override.</Text>
          </View>
        )}

        <View style={[styles.aiBadgeRow, { marginTop: spacing.md }]}>
          <Text style={[typography.label, { width: '100%', marginBottom: spacing.xs }]}>Lead temperature</Text>
          {(['hot', 'warm', 'cold'] as const).map((s) => {
            const sel = leadStatus === s;
            const color = s === 'hot' ? colors.error : s === 'warm' ? colors.warning : colors.info;
            return (
              <Pressable key={s} testID={`lead-${s}`} onPress={() => setLeadStatus(s)} style={[styles.leadChip, sel && { backgroundColor: color, borderColor: color }]}>
                <View style={[styles.leadDot, { backgroundColor: sel ? '#fff' : color }]} />
                <Text style={[styles.leadChipTxt, sel && { color: '#fff' }]}>{s.toUpperCase()}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.form}>
          <Field label="Name" value={name} onChangeText={setName} testID="scan-field-name" />
          <Field label="Title" value={title} onChangeText={setTitle} testID="scan-field-title" />
          <Field label="Company" value={company} onChangeText={setCompany} testID="scan-field-company" />
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" testID="scan-field-email" />
          <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" testID="scan-field-phone" />
          <Field label="Phone (2)" value={phone2} onChangeText={setPhone2} keyboardType="phone-pad" testID="scan-field-phone2" />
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
  cardImagesRow: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.xl, marginTop: spacing.sm },
  cardImgWrap: { flex: 1, height: 130, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceSecondary, position: 'relative' },
  cardImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  cardSideLabel: { position: 'absolute', bottom: 6, left: 8, color: '#fff', fontSize: 10, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 2, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  addBack: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', gap: 4 },
  addBackTxt: { color: colors.brandPrimary, fontSize: 12, fontWeight: '600' },
  aiBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginHorizontal: spacing.xl, marginTop: spacing.md },
  aiBadge: { flexDirection: 'row', gap: 6, backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, alignItems: 'center' },
  aiBadgeTxt: { color: colors.brandPrimary, fontSize: 12, fontWeight: '600' },
  form: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, gap: spacing.xs },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radius.md, fontSize: 15, color: colors.onSurface, marginTop: spacing.xs },
  stickyCta: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.xl, paddingTop: spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  secondaryBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandTertiary, paddingVertical: spacing.md, borderRadius: radius.lg },
  secondaryBtnTxt: { color: colors.brandPrimary, fontWeight: '600' },
  primaryBtn: { flex: 1.4, flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandPrimary, paddingVertical: spacing.md, borderRadius: radius.lg },
  primaryBtnTxt: { color: '#fff', fontWeight: '600' },
});
