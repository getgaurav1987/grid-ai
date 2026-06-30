import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { api } from './api';

// Register the native device push token with backend. Best-effort, never throws.
export async function registerForPushAsync(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const settings = await Notifications.getPermissionsAsync();
    let status = settings.status;
    if (status !== 'granted') {
      const req = await Notifications.requestPermissionsAsync();
      status = req.status;
    }
    if (status !== 'granted') return;

    const tokenResp = await Notifications.getDevicePushTokenAsync();
    if (!tokenResp?.data) return;
    await api.registerPush({ platform: Platform.OS as 'android' | 'ios', device_token: String(tokenResp.data) });
  } catch {
    // swallow — push registration is non-blocking
  }
}
