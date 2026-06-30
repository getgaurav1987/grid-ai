import { useCallback, useState } from 'react';
import {
  View, Text, FlatList, TextInput, Pressable, StyleSheet, RefreshControl, ActivityIndicator, ScrollView,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function Contacts() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [lead, setLead] = useState<'all' | 'hot' | 'warm' | 'cold'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (query?: string, l?: string) => {
    try {
      const list = await api.listContacts({ q: query, lead_status: (l && l !== 'all') ? l : undefined });
      setItems(list);
    } catch {}
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { setLoading(true); load(q, lead); }, [load, q, lead]));

  const onRefresh = async () => { setRefreshing(true); await load(q, lead); setRefreshing(false); };

  const initials = (name: string) =>
    name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('');

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, paddingTop: insets.top }} testID="contacts-screen">
      <View style={styles.header}>
        <Text style={styles.title}>Contacts</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable testID="contacts-export-btn" style={styles.headerBtn} onPress={async () => {
            try {
              const Sharing = await import('expo-sharing');
              const FileSystem = await import('expo-file-system/legacy');
              const url = api.contactsCsvUrl();
              const res = await fetch(url);
              const body = await res.text();
              const path = FileSystem.cacheDirectory + 'grid_contacts.csv';
              await FileSystem.writeAsStringAsync(path, body);
              if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(path, { mimeType: 'text/csv', dialogTitle: 'Export contacts to Google Sheets' });
              }
            } catch {}
          }}>
            <Ionicons name="cloud-download-outline" size={20} color={colors.brandPrimary} />
          </Pressable>
          <Pressable testID="contacts-add-btn" style={styles.headerBtn} onPress={() => router.push('/(tabs)/scan')}>
            <Ionicons name="add" size={22} color={colors.brandPrimary} />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={colors.onSurfaceTertiary} />
        <TextInput
          testID="contacts-search-input"
          value={q}
          onChangeText={(t) => { setQ(t); load(t, lead); }}
          placeholder="Search by name, company, email"
          placeholderTextColor={colors.onSurfaceTertiary}
          style={styles.searchInput}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(['all', 'hot', 'warm', 'cold'] as const).map((s) => {
          const sel = lead === s;
          const color = s === 'hot' ? colors.error : s === 'warm' ? colors.warning : s === 'cold' ? colors.info : colors.brandPrimary;
          return (
            <Pressable key={s} testID={`filter-${s}`} onPress={() => { setLead(s); load(q, s); }} style={[styles.filterChip, sel && { backgroundColor: color, borderColor: color }]}>
              {s !== 'all' && <View style={[styles.filterDot, { backgroundColor: sel ? '#fff' : color }]} />}
              <Text style={[styles.filterTxt, sel && { color: '#fff' }]}>{s.toUpperCase()}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brandPrimary} /></View>
      ) : items.length === 0 ? (
        <View style={styles.empty} testID="contacts-empty">
          <View style={styles.emptyIcon}><Ionicons name="people-outline" size={36} color={colors.brandPrimary} /></View>
          <Text style={styles.emptyTitle}>No contacts yet</Text>
          <Text style={styles.emptySub}>Scan your first business card to start building your network.</Text>
          <Pressable testID="contacts-empty-scan" onPress={() => router.push('/(tabs)/scan')} style={styles.emptyCta}>
            <Ionicons name="scan" size={18} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '600' }}>Scan a card</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => it.id}
          contentContainerStyle={{ paddingBottom: spacing.xxxl }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.divider, marginLeft: 72 }} />}
          renderItem={({ item }) => (
            <Pressable
              testID={`contact-row-${item.id}`}
              onPress={() => router.push({ pathname: '/contact/[id]', params: { id: item.id } })}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceSecondary }]}
            >
              <View style={styles.avatar}><Text style={styles.avatarTxt}>{initials(item.name || '?') || '?'}</Text></View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
                  {!!item.lead_status && (
                    <View style={[styles.miniDot, {
                      backgroundColor: item.lead_status === 'hot' ? colors.error : item.lead_status === 'cold' ? colors.info : colors.warning,
                    }]} />
                  )}
                </View>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {[item.title, item.company].filter(Boolean).join(' · ') || item.email || ' '}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  title: { ...typography.h1 },
  headerBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  searchWrap: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary, marginHorizontal: spacing.xl,
    paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border,
    marginBottom: spacing.md,
  },
  searchInput: { flex: 1, paddingVertical: spacing.md, fontSize: 14, color: colors.onSurface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, gap: spacing.md },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandTertiary, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { ...typography.h3 },
  emptySub: { ...typography.body, color: colors.onSurfaceSecondary, textAlign: 'center' },
  emptyCta: { flexDirection: 'row', gap: spacing.sm, backgroundColor: colors.brandPrimary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.lg, marginTop: spacing.md, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandPrimary, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#fff', fontWeight: '700' },
  rowName: { ...typography.h3, fontSize: 16 },
  rowSub: { ...typography.caption, marginTop: 2 },
  filterRow: { gap: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  filterChip: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexShrink: 0, height: 36 },
  filterTxt: { fontWeight: '700', fontSize: 11, color: colors.onSurface, letterSpacing: 0.4 },
  filterDot: { width: 7, height: 7, borderRadius: 4 },
  miniDot: { width: 8, height: 8, borderRadius: 4 },
});
