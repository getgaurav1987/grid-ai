import { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { getStoredSession, getToken } from '@/src/api';
import { colors } from '@/src/theme';

export default function Index() {
  const router = useRouter();
  useEffect(() => {
    (async () => {
      const token = await getToken();
      const sess = await getStoredSession();
      router.replace(token && sess ? '/(tabs)' : '/onboarding');
    })();
  }, [router]);

  return (
    <View style={styles.c} testID="boot-loader">
      <ActivityIndicator color={colors.brandPrimary} />
    </View>
  );
}

const styles = StyleSheet.create({
  c: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
});
