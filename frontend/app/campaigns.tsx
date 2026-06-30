import { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Alert, TextInput, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function Campaigns() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [name, setName] = useState('');
  const [channel, setChannel] = useState<'email' | 'whatsapp'>('whatsapp');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try { setItems(await api.listCampaigns()); } catch {} finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const create = async () => {
    if (!name.trim()) { Alert.alert('Name required'); return; }
    setSaving(true);
    try {
      const c = await api.listContacts();
      await api.createCampaign({ name, channel, message, audience_count: c.length });
      setModal(false); setName(''); setMessage(''); load();
    } catch (e: any) { Alert.alert('Error', e?.message); } finally { setSaving(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }} testID="campaigns-screen">
      <View style={styles.header}>
        <Pressable testID="campaigns-back" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.title}>Campaigns</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brandPrimary} /></View>
      ) : items.length === 0 ? (
        <View style={styles.empty} testID="campaigns-empty">
          <View style={styles.emptyIcon}><Ionicons name="megaphone-outline" size={32} color={colors.brandPrimary} /></View>
          <Text style={styles.emptyTitle}>No campaigns yet</Text>
          <Text style={styles.emptySub}>Send personalized email or WhatsApp blasts to your contacts.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.md, paddingBottom: 100 }}>
          {items.map((c) => (
            <View key={c.id} style={styles.card} testID={`campaign-${c.id}`}>
              <View style={[styles.cardIcon, { backgroundColor: c.channel === 'whatsapp' ? '#DCFCE7' : colors.brandTertiary }]}>
                <Ionicons name={c.channel === 'whatsapp' ? 'logo-whatsapp' : 'mail'} size={20} color={c.channel === 'whatsapp' ? '#15803D' : colors.brandPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{c.name}</Text>
                <Text style={styles.cardSub}>{c.audience_count} recipients · {c.status}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}

      <Pressable testID="campaigns-fab" onPress={() => setModal(true)} style={[styles.fab, { bottom: insets.bottom + 24 }]}>
        <Ionicons name="add" size={28} color="#fff" />
      </Pressable>

      <Modal visible={modal} animationType="slide" onRequestClose={() => setModal(false)} transparent>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalRoot}>
          <View style={styles.modalSheet}>
            <View style={styles.handle} />
            <Text style={styles.modalTitle}>New campaign</Text>
            <Text style={typography.label}>Name</Text>
            <TextInput testID="campaign-name-input" value={name} onChangeText={setName} placeholder="Q4 product launch" placeholderTextColor={colors.onSurfaceTertiary} style={styles.input} />
            <Text style={[typography.label, { marginTop: spacing.md }]}>Channel</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
              {(['whatsapp', 'email'] as const).map((c) => (
                <Pressable key={c} testID={`campaign-channel-${c}`} onPress={() => setChannel(c)} style={[styles.chip, channel === c && styles.chipActive]}>
                  <Ionicons name={c === 'whatsapp' ? 'logo-whatsapp' : 'mail'} size={16} color={channel === c ? '#fff' : colors.onSurface} />
                  <Text style={[styles.chipTxt, channel === c && { color: '#fff' }]}>{c}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[typography.label, { marginTop: spacing.md }]}>Message</Text>
            <TextInput testID="campaign-msg-input" value={message} onChangeText={setMessage} placeholder="Hey {name}, …" placeholderTextColor={colors.onSurfaceTertiary} multiline style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]} />
            <View style={{ flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg }}>
              <Pressable testID="campaign-cancel" onPress={() => setModal(false)} style={[styles.btn, { flex: 1, backgroundColor: colors.surfaceSecondary }]}>
                <Text style={{ color: colors.onSurface, fontWeight: '600' }}>Cancel</Text>
              </Pressable>
              <Pressable testID="campaign-save" onPress={create} style={[styles.btn, { flex: 1.4, backgroundColor: colors.brandPrimary }]}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '600' }}>Create</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceSecondary, alignItems: 'center', justifyContent: 'center' },
  title: { ...typography.h2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { ...typography.h3 },
  emptySub: { ...typography.body, color: colors.onSurfaceSecondary, textAlign: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surfaceSecondary, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  cardIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  cardName: { ...typography.h3, fontSize: 15 },
  cardSub: { ...typography.caption, marginTop: 2 },
  fab: { position: 'absolute', right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  modalRoot: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: colors.surface, padding: spacing.xl, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: spacing.xs },
  handle: { width: 36, height: 4, backgroundColor: colors.borderStrong, alignSelf: 'center', borderRadius: 2, marginBottom: spacing.md },
  modalTitle: { ...typography.h2, marginBottom: spacing.md },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radius.md, fontSize: 14, color: colors.onSurface, marginTop: spacing.sm },
  chip: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipTxt: { fontWeight: '600', fontSize: 13, color: colors.onSurface, textTransform: 'capitalize' },
  btn: { paddingVertical: spacing.md, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
});
