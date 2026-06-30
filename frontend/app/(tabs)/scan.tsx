import { useState } from 'react';
import {
  View, Text, Pressable, StyleSheet, ActivityIndicator, Alert, Image as RNImage,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '@/src/api';
import { colors, spacing, radius, typography } from '@/src/theme';

export default function Scan() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const pick = async (mode: 'camera' | 'library') => {
    try {
      let res: ImagePicker.ImagePickerResult;
      if (mode === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Camera access', 'Please enable camera access in Settings to scan cards.');
          return;
        }
        res = await ImagePicker.launchCameraAsync({
          base64: true, quality: 0.7, mediaTypes: ImagePicker.MediaTypeOptions.Images,
        });
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Photos access', 'Please enable photo library access to upload cards.');
          return;
        }
        res = await ImagePicker.launchImageLibraryAsync({
          base64: true, quality: 0.7, mediaTypes: ImagePicker.MediaTypeOptions.Images,
        });
      }
      if (res.canceled || !res.assets?.[0]?.base64) return;
      const b64 = res.assets[0].base64!;
      setPreview(`data:image/jpeg;base64,${b64}`);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await runScan(b64);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to capture image');
    }
  };

  const runScan = async (b64: string) => {
    setBusy(true);
    try {
      const result = await api.scanCard(b64);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // Dedup check (best-effort, don't block)
      let match: any = null;
      try {
        match = await api.match({ name: result.name, email: result.email, phones: result.phones, company: result.company });
      } catch {}
      router.push({
        pathname: '/scan-result',
        params: {
          ...result,
          phones: JSON.stringify(result.phones),
          image_b64: b64,
          match_payload: match ? JSON.stringify(match) : '',
        } as any,
      });
    } catch (e: any) {
      Alert.alert('Scan failed', e?.message || 'Could not extract contact info. Try a clearer shot.');
    } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }} testID="scan-screen">
      <View style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
        <Text style={styles.title}>Scan card</Text>
        <Text style={styles.subtitle}>AI extracts name, email, phone, company — instantly.</Text>
      </View>

      <View style={styles.previewWrap}>
        {preview ? (
          <RNImage source={{ uri: preview }} style={styles.previewImg} />
        ) : (
          <LinearGradient
            colors={['#F4F5F4', '#E3ECE7']}
            style={styles.previewPlaceholder}
          >
            <View style={styles.frameCorner1} />
            <View style={styles.frameCorner2} />
            <View style={styles.frameCorner3} />
            <View style={styles.frameCorner4} />
            <Ionicons name="scan-outline" size={64} color={colors.brandPrimary} />
            <Text style={styles.previewText}>Align the card inside the frame</Text>
          </LinearGradient>
        )}
        {busy && (
          <View style={styles.scanningOverlay}>
            <ActivityIndicator color="#fff" size="large" />
            <Text style={styles.scanningText}>Extracting with AI…</Text>
          </View>
        )}
      </View>

      <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Pressable
          testID="scan-take-photo-btn"
          onPress={() => pick('camera')}
          disabled={busy}
          style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }, busy && { opacity: 0.5 }]}
        >
          <Ionicons name="camera" size={20} color={colors.onBrandPrimary} />
          <Text style={styles.primaryBtnText}>Take a photo</Text>
        </Pressable>
        <Pressable
          testID="scan-upload-btn"
          onPress={() => pick('library')}
          disabled={busy}
          style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.85 }, busy && { opacity: 0.5 }]}
        >
          <Ionicons name="image-outline" size={20} color={colors.brandPrimary} />
          <Text style={styles.secondaryBtnText}>Upload from library</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  title: { ...typography.h1 },
  subtitle: { ...typography.body, color: colors.onSurfaceSecondary, marginTop: spacing.xs },
  previewWrap: { flex: 1, margin: spacing.xl, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceSecondary },
  previewImg: { width: '100%', height: '100%', resizeMode: 'cover' },
  previewPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg, padding: spacing.xl },
  previewText: { color: colors.onSurfaceSecondary, fontSize: 14 },
  frameCorner1: { position: 'absolute', top: 24, left: 24, width: 28, height: 28, borderTopWidth: 3, borderLeftWidth: 3, borderColor: colors.brandPrimary, borderTopLeftRadius: 8 },
  frameCorner2: { position: 'absolute', top: 24, right: 24, width: 28, height: 28, borderTopWidth: 3, borderRightWidth: 3, borderColor: colors.brandPrimary, borderTopRightRadius: 8 },
  frameCorner3: { position: 'absolute', bottom: 24, left: 24, width: 28, height: 28, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: colors.brandPrimary, borderBottomLeftRadius: 8 },
  frameCorner4: { position: 'absolute', bottom: 24, right: 24, width: 28, height: 28, borderBottomWidth: 3, borderRightWidth: 3, borderColor: colors.brandPrimary, borderBottomRightRadius: 8 },
  scanningOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(24,28,26,0.55)', alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  scanningText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  actions: { paddingHorizontal: spacing.xl, gap: spacing.md },
  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md,
    backgroundColor: colors.brandPrimary, paddingVertical: spacing.lg, borderRadius: radius.lg,
  },
  primaryBtnText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: '600' },
  secondaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md,
    backgroundColor: colors.brandTertiary, paddingVertical: spacing.lg, borderRadius: radius.lg,
  },
  secondaryBtnText: { color: colors.brandPrimary, fontSize: 16, fontWeight: '600' },
});
