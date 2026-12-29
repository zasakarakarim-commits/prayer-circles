import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export type ApkUpdateInfo = {
  versionCode: number;
  versionName: string;
  apkUrl: string;
};

export type NativePrayerAlert = {
  id: number;
  title: string;
  body: string;
  at: Date;
};

const CHANNEL_ID = 'prayer-times';
const LOCAL_VERSION_CODE = 1; // Verhoog dit bij een nieuwe release als je wilt vergelijken
const VERSION_JSON_URL =
  'https://github.com/zasakarakarim-commits/prayer-circles/releases/latest/download/release-version.json';

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

async function ensureAndroidChannel(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Prayer Times',
      description: 'Prayer start and reminder alerts',
      importance: 4,
      visibility: 1,
    });
  } catch {
    // Kanaal bestaat mogelijk al
  }
}

export async function getNativeNotificationStatus(): Promise<string> {
  if (!isNativeAndroid()) {
    if (typeof Notification === 'undefined') return 'Not supported on this device';
    if (Notification.permission === 'granted') return 'Permission granted';
    if (Notification.permission === 'denied') return 'Blocked in browser settings';
    return 'Permission not requested yet';
  }

  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return 'Permission granted (Android)';
    if (status.display === 'denied') return 'Blocked in Android settings';
    return 'Permission not requested yet';
  } catch {
    return 'Android notifications ready';
  }
}

export async function requestNativeNotificationPermissions(): Promise<{
  granted: boolean;
  statusText: string;
}> {
  if (!isNativeAndroid()) {
    if (typeof Notification === 'undefined') {
      return { granted: false, statusText: 'Not supported on this device' };
    }
    const perm = await Notification.requestPermission();
    return {
      granted: perm === 'granted',
      statusText: perm === 'granted' ? 'Permission granted' : 'Permission not granted',
    };
  }

  await ensureAndroidChannel();
  const res = await LocalNotifications.requestPermissions();
  const granted = res.display === 'granted';
  return {
    granted,
    statusText: granted ? 'Permission granted (Android)' : 'Blocked in Android settings',
  };
}

export async function scheduleNativePrayerAlerts(
  alerts: NativePrayerAlert[],
  enabled: boolean
): Promise<void> {
  if (!isNativeAndroid()) return;

  const ids = alerts.map((a) => ({ id: a.id }));
  try {
    await LocalNotifications.cancel({ notifications: ids });
  } catch {
    // negeer als er nog niets gepland staat
  }

  if (!enabled) return;
  await ensureAndroidChannel();

  const nowMs = Date.now();
  const upcoming = alerts
    .filter((a) => a.at.getTime() > nowMs)
    .map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      channelId: CHANNEL_ID,
      schedule: {
        at: a.at,
        allowWhileIdle: true,
      },
    }));

  if (upcoming.length > 0) {
    await LocalNotifications.schedule({ notifications: upcoming });
  }
}

export async function showNativeNotification(title: string, body: string): Promise<void> {
  if (isNativeAndroid()) {
    await ensureAndroidChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 2147483647),
          title,
          body,
          channelId: CHANNEL_ID,
        },
      ],
    });
    return;
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: '/icon-192.png' });
    } catch {
      // negeer beperkte browsers
    }
  }
}

export async function checkForApkUpdate(): Promise<ApkUpdateInfo | null> {
  if (!isNativeAndroid()) return null;
  if (VERSION_JSON_URL.includes('JOUW_USER')) return null;

  try {
    const res = await CapacitorHttp.get({
      url: `${VERSION_JSON_URL}?t=${Date.now()}`,
    });
    if (res.status < 200 || res.status >= 300) return null;

    const data = (
      typeof res.data === 'string' ? JSON.parse(res.data) : res.data
    ) as Partial<ApkUpdateInfo>;

    if (
      typeof data.versionCode === 'number' &&
      typeof data.versionName === 'string' &&
      typeof data.apkUrl === 'string' &&
      data.versionCode > LOCAL_VERSION_CODE
    ) {
      return {
        versionCode: data.versionCode,
        versionName: data.versionName,
        apkUrl: data.apkUrl,
      };
    }
  } catch (err) {
    console.warn('Update check failed:', err);
  }
  return null;
}

export async function openExternalUrl(url: string): Promise<void> {
  window.open(url, '_blank', 'noopener,noreferrer');
}
