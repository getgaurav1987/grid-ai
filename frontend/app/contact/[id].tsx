import { useCallback, useState } from 'react';
import {
  View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Alert, Linking,
  Image as RNImage, Modal, Platform,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

const LANGS = ['English', 'Spanish', 'French', 'German', 'Hindi', 'Japanese', 'Mandarin', 'Arabic'];

export default function ContactDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [c, setC] = useState<any>(null);
  const [followups, setFollowups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<string>('');
  const [translateOpen, setTranslateOpen] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);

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

  const translate = async (lang: string) => {
    setTranslateOpen(false);
    setTranslating(true);
    try {
      const updated = await api.translate(String(id), lang);
      setC(updated);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) { Alert.alert('Translate failed', e?.message || ''); }
    finally { setTranslating(false); }
  };

  const exportVCard = async () => {
    try {
      const res = await fetch(api.contactVcardUrl(String(id)));
      const body = await res.text();
      const path = FileSystem.cacheDirectory + `${c.name.replace(/\W+/g, '_')}.vcf`;
      await FileSystem.writeAsStringAsync(path, body);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, { mimeType: 'text/vcard', dialogTitle: 'Save to Contacts' });
      } else {
        Alert.alert('Saved', `vCard saved to ${path}`);
      }
    } catch (e: any) { Alert.alert('Export failed', e?.message || ''); }
  };

  const addAttachment = async (kind: 'document' | 'selfie') => {
    try {
      let res: ImagePicker.ImagePickerResult;
      if (kind === 'selfie') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { Alert.alert('Camera access', 'Enable in Settings'); return; }
        res = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.6, cameraType: ImagePicker.CameraType.front });
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert('Library access', 'Enable in Settings'); return; }
        res = await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.6 });
      }
      if (res.canceled || !res.assets?.[0]?.base64) return;
      await api.addAttachment(String(id), { kind, image_b64: res.assets[0].base64!, label: kind === 'selfie' ? 'Selfie' : 'Document' });
      load();
    } catch (e: any) { Alert.alert('Upload failed', e?.message || ''); }
  };

  const removeAttachment = async (aid: string) => {
    Alert.alert('Remove attachment', 'Delete this file?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await api.removeAttachment(String(id), aid); load(); } },
    ]);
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
  const attachments = c.attachments || [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="contact-detail-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={styles.cover}>
          {cover ? (
            <RNImage source={{ uri: cover }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
          ) : (
            <LinearGradient colors={[colors.brandPrimary, colors.brandSecondary]} style={StyleSheet.absoluteFillObject} />
          )}
          <LinearGradient colors={['rgba(24,28,26,0)', 'rgba(24,28,26,0.8)']} style={StyleSheet.absoluteFillObject} />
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
          <View style={styles.metaRow}>
            {!!c.lead_status && (
              <View style={[styles.metaPill, { backgroundColor: c.lead_status === 'hot' ? '#FECACA' : c.lead_status === 'cold' ? '#DBEAFE' : '#FEF3C7' }]} testID={`lead-pill-${c.lead_status}`}>
                <View style={[styles.metaDot, { backgroundColor: c.lead_status === 'hot' ? colors.error : c.lead_status === 'cold' ? colors.info : colors.warning }]} />
                <Text style={[styles.metaPillTxt, { color: c.lead_status === 'hot' ? colors.error : c.lead_status === 'cold' ? colors.info : colors.warning }]}>{c.lead_status?.toUpperCase()}</Text>
              </View>
            )}
            {!!c.owner_name && (
              <View style={[styles.metaPill, { backgroundColor: colors.surfaceSecondary }]} testID="owner-pill">
                <Ionicons name="person-circle-outline" size={12} color={colors.onSurfaceSecondary} />
                <Text style={[styles.metaPillTxt, { color: colors.onSurfaceSecondary }]}>Owned by {c.owner_name}</Text>
              </View>
            )}
            {!!c.event && (
              <View style={styles.metaPill}><Ionicons name="location" size={12} color={colors.brandPrimary} /><Text style={styles.metaPillTxt}>Met at {c.event}</Text></View>
            )}
            {!!c.translated_to && (
              <View style={[styles.metaPill, { backgroundColor: '#FEF3C7' }]}>
                <Ionicons name="language" size={12} color={colors.warning} />
                <Text style={[styles.metaPillTxt, { color: colors.warning }]}>Translated → {c.translated_to}</Text>
              </View>
            )}
          </View>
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

        <View style={styles.toolStrip}>
          <ToolBtn icon="person-add-outline" label="Save to Contacts" testID="tool-vcard" onPress={exportVCard} />
          <ToolBtn icon="language-outline" label={translating ? 'Translating…' : 'Translate'} testID="tool-translate" onPress={() => setTranslateOpen(true)} disabled={translating} />
          <ToolBtn icon="attach-outline" label="Add doc" testID="tool-add-doc" onPress={() => addAttachment('document')} />
          <ToolBtn icon="camera-reverse-outline" label="Selfie" testID="tool-add-selfie" onPress={() => addAttachment('selfie')} />
          <ToolBtn icon="videocam-outline" label="Add video" testID="tool-add-video" onPress={async () => {
            // Quick prompt: ask user for URL (web/mobile)
            const url = await new Promise<string | null>((resolve) => {
              if (Platform.OS === 'web') {
                resolve(window.prompt('Paste a video URL (YouTube, Vimeo, MP4 link)'));
              } else {
                Alert.prompt?.('Add video', 'Paste a video URL (YouTube / MP4)', (val: string) => resolve(val));
                if (!(Alert as any).prompt) resolve(null);
              }
            });
            if (!url) return;
            await api.addAttachment(String(id), { kind: 'video', label: 'Video', video_url: url });
            load();
          }} />
          <ToolBtn icon="share-social-outline" label="Share profile" testID="tool-share-profile" onPress={async () => {
            if (!c.public_slug) { Alert.alert('Profile', 'This contact has no public profile yet.'); return; }
            const url = api.publicProfileUrl(c.public_slug);
            try {
              const Sharing = await import('expo-sharing');
              if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(url);
              else Alert.alert('Public link', url);
            } catch { Alert.alert('Public link', url); }
          }} />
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

        {!!(c.image_back_b64) && (
          <Section title="Card sides">
            <View style={styles.cardSidesRow}>
              <Pressable onPress={() => c.image_b64 && setPreviewing(`data:image/jpeg;base64,${c.image_b64}`)} style={styles.cardSideThumb}>
                <RNImage source={{ uri: `data:image/jpeg;base64,${c.image_b64}` }} style={styles.cardSideImg} />
                <Text style={styles.cardSideTxt}>Front</Text>
              </Pressable>
              <Pressable onPress={() => setPreviewing(`data:image/jpeg;base64,${c.image_back_b64}`)} style={styles.cardSideThumb}>
                <RNImage source={{ uri: `data:image/jpeg;base64,${c.image_back_b64}` }} style={styles.cardSideImg} />
                <Text style={styles.cardSideTxt}>Back</Text>
              </Pressable>
            </View>
          </Section>
        )}

        {attachments.length > 0 && (
          <Section title={`Documents & selfies (${attachments.length})`}>
            <View style={styles.attRow}>
              {attachments.map((a: any) => (
                <Pressable key={a.id} testID={`att-${a.id}`} onLongPress={() => removeAttachment(a.id)} onPress={() => setPreviewing(`data:image/jpeg;base64,${a.image_b64}`)} style={styles.attThumb}>
                  <RNImage source={{ uri: `data:image/jpeg;base64,${a.image_b64}` }} style={styles.attImg} />
                  <View style={styles.attBadge}><Ionicons name={a.kind === 'selfie' ? 'happy-outline' : 'document-text'} size={12} color="#fff" /></View>
                </Pressable>
              ))}
            </View>
            <Text style={styles.attHint}>Long-press to remove</Text>
          </Section>
        )}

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

      {/* Translate language modal */}
      <Modal visible={translateOpen} transparent animationType="slide" onRequestClose={() => setTranslateOpen(false)}>
        <Pressable style={styles.modalRoot} onPress={() => setTranslateOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.handle} />
            <Text style={styles.modalTitle}>Translate to…</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {LANGS.map((l) => (
                <Pressable key={l} testID={`lang-${l}`} onPress={() => translate(l)} style={styles.langChip}>
                  <Text style={styles.langChipTxt}>{l}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Image preview */}
      <Modal visible={!!previewing} transparent animationType="fade" onRequestClose={() => setPreviewing(null)}>
        <Pressable style={styles.previewRoot} onPress={() => setPreviewing(null)}>
          {previewing && <RNImage source={{ uri: previewing }} style={styles.previewImg} resizeMode="contain" />}
          <Pressable style={[styles.coverIconBtn, { position: 'absolute', top: insets.top + 12, right: 16 }]} onPress={() => setPreviewing(null)}>
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
        </Pressable>
      </Modal>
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

function ToolBtn({ icon, label, testID, onPress, disabled }: any) {
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.toolBtn, pressed && { opacity: 0.85 }, disabled && { opacity: 0.5 }]}>
      <Ionicons name={icon} size={16} color={colors.brandPrimary} />
      <Text style={styles.toolBtnTxt}>{label}</Text>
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
  coverIconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  profile: { alignItems: 'center', marginTop: -36, paddingHorizontal: spacing.xl, gap: spacing.xs },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surface, borderWidth: 3, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontSize: 24, fontWeight: '700', color: colors.brandPrimary },
  name: { ...typography.h2, marginTop: spacing.sm },
  title: { ...typography.body, color: colors.onSurfaceSecondary },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginTop: spacing.sm },
  metaPill: { flexDirection: 'row', gap: 4, alignItems: 'center', backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.pill },
  metaPillTxt: { color: colors.brandPrimary, fontSize: 12, fontWeight: '600' },
  metaDot: { width: 6, height: 6, borderRadius: 3 },
  quickActions: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, marginTop: spacing.lg },
  qa: { alignItems: 'center', gap: 4 },
  qaIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  qaLabel: { fontSize: 11, color: colors.onSurfaceSecondary, fontWeight: '600' },
  toolStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.xl, marginTop: spacing.lg },
  toolBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill },
  toolBtnTxt: { color: colors.brandPrimary, fontWeight: '600', fontSize: 12 },
  sectionTitle: { ...typography.label, paddingHorizontal: spacing.xl, marginBottom: spacing.sm, textTransform: 'uppercase', letterSpacing: 0.5 },
  sectionBody: { marginHorizontal: spacing.xl, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomColor: colors.divider, borderBottomWidth: 1 },
  infoLabel: { fontSize: 14, color: colors.onSurface, flexShrink: 1 },
  cardSidesRow: { flexDirection: 'row', gap: spacing.md, padding: spacing.md },
  cardSideThumb: { flex: 1, height: 110, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface, position: 'relative' },
  cardSideImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  cardSideTxt: { position: 'absolute', bottom: 6, left: 8, color: '#fff', fontSize: 10, fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  attRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.md },
  attThumb: { width: 80, height: 80, borderRadius: radius.md, overflow: 'hidden', position: 'relative', backgroundColor: colors.surface },
  attImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  attBadge: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(30,77,59,0.85)', alignItems: 'center', justifyContent: 'center' },
  attHint: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, fontSize: 11, color: colors.onSurfaceTertiary },
  suggestBtn: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.lg, paddingHorizontal: spacing.lg },
  suggestionBox: { padding: spacing.lg, gap: spacing.md },
  suggestionTxt: { fontSize: 14, lineHeight: 20, color: colors.onSurface },
  suggestionSend: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: '#25D366', paddingVertical: spacing.md, borderRadius: radius.md },
  fuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomColor: colors.divider, borderBottomWidth: 1 },
  modalRoot: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: colors.surface, padding: spacing.xl, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { width: 36, height: 4, backgroundColor: colors.borderStrong, alignSelf: 'center', borderRadius: 2, marginBottom: spacing.md },
  modalTitle: { ...typography.h2, marginBottom: spacing.md },
  langChip: { backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.pill },
  langChipTxt: { color: colors.brandPrimary, fontWeight: '600' },
  previewRoot: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', alignItems: 'center', justifyContent: 'center' },
  previewImg: { width: '100%', height: '100%' },
});
