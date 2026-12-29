import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from './supabase';

const PRAYER_CHANNEL_ID = 'prayer-times';
const DEFAULT_RELEASE_URL =
  (import.meta.env.VITE_RELEASE_MANIFEST_URL as string | undefined) ?? '';

export interface NativeNotificationStatus {
  granted: boolean;
  permission: NotificationPermission | 'prompt' | 'unsupported';
  statusText: string;
}

export interface ScheduledPrayerAlertInput {
  id: number;
  title: string;
  body: string;
  at: Date;
}

export interface ApkUpdateInfo {
  hasUpdate: boolean;
  granted?: boolean;
  statusText?: string;
  versionCode: number;
  versionName: string;
  apkUrl: string;
}

interface ReleaseVersionManifest {
  versionCode?: number;
  versionName?: string;
  apkUrl?: string;
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function ensureAndroidChannel(): Promise<void> {
  if (!isNativeAndroid()) return;

  try {
    await LocalNotifications.createChannel({
      id: PRAYER_CHANNEL_ID,
      name: 'Prayer Reminders',
      description: 'Prayer times and nudge alerts',
      importance: 5,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // Channel may already exist on the device
  }
}

export async function getNativeNotificationStatus(): Promise<NativeNotificationStatus> {
  if (isNativeAndroid()) {
    const perm = await LocalNotifications.checkPermissions();
    const granted = perm.display === 'granted';
    const permission: NativeNotificationStatus['permission'] = granted
      ? 'granted'
      : perm.display === 'denied'
        ? 'denied'
        : 'prompt';
    return {
      granted,
      permission,
      statusText: granted ? 'Enabled' : perm.display === 'denied' ? 'Blocked' : 'Not enabled',
    };
  }

  if (typeof Notification === 'undefined') {
    return { granted: false, permission: 'unsupported', statusText: 'Unsupported' };
  }

  const permission = Notification.permission;
  const granted = permission === 'granted';
  return {
    granted,
    permission,
    statusText: granted ? 'Enabled' : permission === 'denied' ? 'Blocked' : 'Not enabled',
  };
}

export async function requestNativeNotificationPermissions(): Promise<NativeNotificationStatus> {
  if (isNativeAndroid()) {
    await LocalNotifications.requestPermissions();
    return getNativeNotificationStatus();
  }

  if (typeof Notification === 'undefined') {
    return { granted: false, permission: 'unsupported', statusText: 'Unsupported' };
  }

  await Notification.requestPermission();
  return getNativeNotificationStatus();
}

export async function showNativeNotification(
  title: string,
  body: string,
  id = Math.floor(Date.now() % 2147483647)
): Promise<void> {
  if (!isNativeAndroid()) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
    return;
  }

  const status = await getNativeNotificationStatus();
  if (!status.granted) {
    const req = await requestNativeNotificationPermissions();
    if (!req.granted) return;
  }

  await ensureAndroidChannel();

  await LocalNotifications.schedule({
    notifications: [
      {
        id,
        title,
        body,
        channelId: PRAYER_CHANNEL_ID,
        schedule: { at: new Date(Date.now() + 250) },
      },
    ],
  });
}

export async function scheduleNativePrayerAlerts(
  alerts: ScheduledPrayerAlertInput[],
  enabled = true
): Promise<void> {
  if (!isNativeAndroid() || !enabled) return;

  const status = await getNativeNotificationStatus();
  if (!status.granted) return;

  await ensureAndroidChannel();

  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({ notifications: pending.notifications });
  }

  const futureAlerts = alerts.filter((a) => a.at.getTime() > Date.now());
  if (futureAlerts.length === 0) return;

  await LocalNotifications.schedule({
    notifications: futureAlerts.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      channelId: PRAYER_CHANNEL_ID,
      schedule: { at: a.at, allowWhileIdle: true },
    })),
  });
}

export async function fetchReleaseMetadata<T>(url: string): Promise<T> {
  if (isNativeAndroid()) {
    const res = await CapacitorHttp.get({
      url,
      headers: { Accept: 'application/json' },
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Release check failed with HTTP ${res.status}`);
    }
    return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
  }

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Release check failed with HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function checkForApkUpdate(
  manifestUrl = DEFAULT_RELEASE_URL,
  currentVersionCode = 1
): Promise<ApkUpdateInfo | null> {
  if (!manifestUrl) return null;

  try {
    const manifest = await fetchReleaseMetadata<ReleaseVersionManifest>(manifestUrl);
    const remoteCode = Number(manifest.versionCode ?? 0);
    const remoteName = String(manifest.versionName ?? '');
    const apkUrl = String(manifest.apkUrl ?? '');

    if (!remoteCode || !apkUrl) return null;

    return {
      hasUpdate: remoteCode > currentVersionCode,
      versionCode: remoteCode,
      versionName: remoteName,
      apkUrl,
    };
  } catch {
    return null;
  }
}

export async function openExternalUrl(url: string, _target?: string): Promise<void> {
  if (isNativeAndroid()) {
    window.open(url, '_system');
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function registerAndroidPushToken(userId: string): Promise<void> {
  if (!isNativeAndroid()) return;

  const perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return;

  await ensureAndroidChannel();

  await PushNotifications.removeAllListeners();

  PushNotifications.addListener('registration', async ({ value: token }) => {
    await supabase.from('device_tokens').upsert(
      {
        user_id: userId,
        token,
        platform: 'android',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,token' }
    );
  });

  PushNotifications.addListener('registrationError', (err) => {
    console.error('Push registration failed:', err);
  });

  PushNotifications.addListener('pushNotificationReceived', async (notification) => {
    const title = notification.title ?? 'Prayer Nudge';
    const body = notification.body ?? 'Someone sent you a reminder.';
    await showNativeNotification(title, body);
  });

  await PushNotifications.register();
}
