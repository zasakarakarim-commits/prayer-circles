import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Coordinates,
  CalculationMethod,
  PrayerTimes,
  type CalculationParameters,
} from 'adhan';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
type MethodKey = 'Turkey' | 'MWL' | 'ISNA' | 'UmmAlQura';
type TabKey = 'today' | 'history';
type HistoryScope = 'me' | 'circle';
type AppearanceMode = 'emerald' | 'midnight';
type LocationMode = 'gps' | 'custom';

type CircleInfo = {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
};

type MemberProgress = {
  user_id: string;
  display_name: string;
  completed: Record<PrayerKey, boolean>;
};

type DayHistory = {
  date: string;
  completed: Record<PrayerKey, boolean>;
};

type CircleDayHistory = {
  date: string;
  members: {
    user_id: string;
    display_name: string;
    count: number;
    completed: Record<PrayerKey, boolean>;
  }[];
};

type SavedLocation = {
  mode: LocationMode;
  label: string;
  lat: number;
  lng: number;
};

const PRESET_CITIES: { label: string; lat: number; lng: number }[] = [
  { label: 'The Hague', lat: 52.0705, lng: 4.3007 },
  { label: 'Amsterdam', lat: 52.3676, lng: 4.9041 },
  { label: 'Rotterdam', lat: 51.9244, lng: 4.4777 },
  { label: 'Utrecht', lat: 52.0907, lng: 5.1214 },
  { label: 'Mecca', lat: 21.4225, lng: 39.8262 },
  { label: 'Istanbul', lat: 41.0082, lng: 28.9784 },
];

const PRAYERS: { key: PrayerKey; label: string; arabic: string }[] = [
  { key: 'fajr', label: 'Fajr', arabic: 'الفجر' },
  { key: 'dhuhr', label: 'Dhuhr', arabic: 'الظهر' },
  { key: 'asr', label: 'Asr', arabic: 'العصر' },
  { key: 'maghrib', label: 'Maghrib', arabic: 'المغرب' },
  { key: 'isha', label: 'Isha', arabic: 'العشاء' },
];

const METHODS: Record<MethodKey, { label: string; create: () => CalculationParameters }> = {
  Turkey: {
    label: 'Diyanet (Turkey)',
    create: () => {
      const params = CalculationMethod.Turkey();
      params.adjustments.fajr = 0;
      params.adjustments.sunrise = -7;
      params.adjustments.dhuhr = 5;
      params.adjustments.asr = 4;
      params.adjustments.maghrib = 7;
      params.adjustments.isha = 0;
      return params;
    },
  },
  MWL: { label: 'Muslim World League', create: () => CalculationMethod.MuslimWorldLeague() },
  ISNA: { label: 'ISNA', create: () => CalculationMethod.NorthAmerica() },
  UmmAlQura: { label: 'Umm al-Qura', create: () => CalculationMethod.UmmAlQura() },
};

const emptyChecks = (): Record<PrayerKey, boolean> => ({
  fajr: false,
  dhuhr: false,
  asr: false,
  maghrib: false,
  isha: false,
});

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeInviteCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function getInitial(name: string): string {
  const trimmed = (name || '?').trim();
  return trimmed ? trimmed[0].toUpperCase() : '?';
}

const DEFAULT_LOCATION: SavedLocation = {
  mode: 'gps',
  label: 'The Hague (default)',
  lat: 52.0705,
  lng: 4.3007,
};

export default function App() {
  const [tab, setTab] = useState<TabKey>('today');
  const [historyScope, setHistoryScope] = useState<HistoryScope>('me');
  const [showCirclesPanel, setShowCirclesPanel] = useState(false);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);

  const [now, setNow] = useState(() => new Date());
  const todayKey = getLocalDateKey(now);
  const storageKey = `prayer-log-${todayKey}`;

  // Settings state
  const [appearance, setAppearance] = useState<AppearanceMode>(() => {
    const saved = localStorage.getItem('prayer-appearance') as AppearanceMode | null;
    return saved === 'midnight' ? 'midnight' : 'emerald';
  });

  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('prayer-notifications') === 'true';
  });
  const [notifyAtStart, setNotifyAtStart] = useState<boolean>(() => {
    return localStorage.getItem('prayer-notify-start') !== 'false';
  });
  const [notifySelfBeforeEnd, setNotifySelfBeforeEnd] = useState<boolean>(() => {
    return localStorage.getItem('prayer-notify-self-before-end') === 'true';
  });
  const [selfBeforeEndMins, setSelfBeforeEndMins] = useState<number>(() => {
    const saved = Number(localStorage.getItem('prayer-self-before-end-mins'));
    return Number.isFinite(saved) && saved > 0 ? saved : 20;
  });
  const [notifyCircleBeforeEnd, setNotifyCircleBeforeEnd] = useState<boolean>(() => {
    return localStorage.getItem('prayer-notify-circle-before-end') === 'true';
  });
  const [circleBeforeEndMins, setCircleBeforeEndMins] = useState<number>(() => {
    const saved = Number(localStorage.getItem('prayer-circle-before-end-mins'));
    return Number.isFinite(saved) && saved > 0 ? saved : 15;
  });

  const [notificationStatus, setNotificationStatus] = useState<string>(() => {
    if (typeof Notification === 'undefined') return 'Not supported on this device';
    if (Notification.permission === 'granted') return 'Permission granted';
    if (Notification.permission === 'denied') return 'Blocked in browser settings';
    return 'Permission not requested yet';
  });

  const [travellerMode, setTravellerMode] = useState<boolean>(() => {
    return localStorage.getItem('prayer-traveller-mode') === 'true';
  });

  const [locationConfig, setLocationConfig] = useState<SavedLocation>(() => {
    try {
      const saved = localStorage.getItem('prayer-location');
      if (saved) return { ...DEFAULT_LOCATION, ...JSON.parse(saved) };
    } catch {
      // ignore malformed config
    }
    return DEFAULT_LOCATION;
  });

  const [customCityLabel, setCustomCityLabel] = useState(locationConfig.label);
  const [customLat, setCustomLat] = useState(String(locationConfig.lat));
  const [customLng, setCustomLng] = useState(String(locationConfig.lng));
  const [settingsNotice, setSettingsNotice] = useState('');

  const [method, setMethod] = useState<MethodKey>(() => {
    const saved = localStorage.getItem('prayer-method') as MethodKey | null;
    return saved && METHODS[saved] ? saved : 'Turkey';
  });

  const [checked, setChecked] = useState<Record<PrayerKey, boolean>>(() => {
    const saved = localStorage.getItem(`prayer-log-${getLocalDateKey(new Date())}`);
    return saved ? JSON.parse(saved) : emptyChecks();
  });

  // Auth & Circles state
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authMessage, setAuthMessage] = useState('');

  const [circles, setCircles] = useState<CircleInfo[]>([]);
  const [selectedCircleId, setSelectedCircleId] = useState<string | null>(null);
  const [members, setMembers] = useState<MemberProgress[]>([]);
  const [newCircleName, setNewCircleName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [circleMessage, setCircleMessage] = useState('');

  // History state
  const [history, setHistory] = useState<DayHistory[]>([]);
  const [circleHistory, setCircleHistory] = useState<CircleDayHistory[]>([]);

  // Track sent notifications per day so we don't spam every second
  const notifiedRef = useRef<Set<string>>(new Set());

  // Persist settings
  useEffect(() => {
    localStorage.setItem('prayer-appearance', appearance);
  }, [appearance]);

  useEffect(() => {
    localStorage.setItem('prayer-notifications', String(notificationsEnabled));
  }, [notificationsEnabled]);

  useEffect(() => {
    localStorage.setItem('prayer-notify-start', String(notifyAtStart));
  }, [notifyAtStart]);

  useEffect(() => {
    localStorage.setItem('prayer-notify-self-before-end', String(notifySelfBeforeEnd));
  }, [notifySelfBeforeEnd]);

  useEffect(() => {
    localStorage.setItem('prayer-self-before-end-mins', String(selfBeforeEndMins));
  }, [selfBeforeEndMins]);

  useEffect(() => {
    localStorage.setItem('prayer-notify-circle-before-end', String(notifyCircleBeforeEnd));
  }, [notifyCircleBeforeEnd]);

  useEffect(() => {
    localStorage.setItem('prayer-circle-before-end-mins', String(circleBeforeEndMins));
  }, [circleBeforeEndMins]);

  useEffect(() => {
    localStorage.setItem('prayer-traveller-mode', String(travellerMode));
  }, [travellerMode]);

  useEffect(() => {
    localStorage.setItem('prayer-location', JSON.stringify(locationConfig));
  }, [locationConfig]);

  // Reset checkmarks automatically when midnight rolls over into a new day
  useEffect(() => {
    const saved = localStorage.getItem(storageKey);
    setChecked(saved ? JSON.parse(saved) : emptyChecks());
  }, [storageKey]);

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(checked));
  }, [checked, storageKey]);

  useEffect(() => {
    localStorage.setItem('prayer-method', method);
  }, [method]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const times = useMemo(() => {
    const coordinates = new Coordinates(locationConfig.lat, locationConfig.lng);
    const params = METHODS[method].create();
    return new PrayerTimes(coordinates, now, params);
  }, [locationConfig.lat, locationConfig.lng, method, todayKey]);

  const tomorrowTimes = useMemo(() => {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const coordinates = new Coordinates(locationConfig.lat, locationConfig.lng);
    const params = METHODS[method].create();
    return new PrayerTimes(coordinates, tomorrow, params);
  }, [locationConfig.lat, locationConfig.lng, method, todayKey]);

  const prayerEndTimes: Record<PrayerKey, Date> = useMemo(
    () => ({
      fajr: times.sunrise,
      dhuhr: times.asr,
      asr: times.maghrib,
      maghrib: times.isha,
      isha: tomorrowTimes.fajr,
    }),
    [times, tomorrowTimes]
  );

  // Trigger prayer start, self-reminder before window ends, and circle-reminder before window ends
  useEffect(() => {
    if (!notificationsEnabled || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    const sendNotification = (title: string, body: string) => {
      try {
        new Notification(title, { body, icon: '/icon-192.png' });
      } catch {
        // ignore notification errors on restricted browsers
      }
    };

    for (const p of PRAYERS) {
      const startTime = times[p.key];
      const endTime = prayerEndTimes[p.key];
      const startDiffMs = now.getTime() - startTime.getTime();
      const remainingMs = endTime.getTime() - now.getTime();

      // 1. At prayer start
      if (notifyAtStart && startDiffMs >= 0 && startDiffMs < 60_000) {
        const key = `${todayKey}-start-${p.key}`;
        if (!notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          sendNotification(
            `${p.label} time`,
            `It's time for ${p.label} (${p.arabic}) in ${locationConfig.label}.`
          );
        }
      }

      // 2. Self reminder X minutes before prayer window ends
      if (notifySelfBeforeEnd && !checked[p.key] && selfBeforeEndMins > 0) {
        const thresholdMs = selfBeforeEndMins * 60_000;
        if (remainingMs > 0 && remainingMs <= thresholdMs) {
          const key = `${todayKey}-self-end-${p.key}-${selfBeforeEndMins}`;
          if (!notifiedRef.current.has(key)) {
            notifiedRef.current.add(key);
            const minsLeft = Math.max(1, Math.ceil(remainingMs / 60_000));
            sendNotification(
              `${p.label} ending soon`,
              `${minsLeft} min left before ${p.label} ends. Don't forget to pray and check it off!`
            );
          }
        }
      }

      // 3. Circle members reminder X minutes before prayer window ends
      if (notifyCircleBeforeEnd && circleBeforeEndMins > 0 && members.length > 0) {
        const thresholdMs = circleBeforeEndMins * 60_000;
        if (remainingMs > 0 && remainingMs <= thresholdMs) {
          const pendingNames = members
            .filter((m) => m.user_id !== session?.user?.id && !m.completed[p.key])
            .map((m) => m.display_name);

          if (pendingNames.length > 0) {
            const key = `${todayKey}-circle-end-${p.key}-${circleBeforeEndMins}`;
            if (!notifiedRef.current.has(key)) {
              notifiedRef.current.add(key);
              const minsLeft = Math.max(1, Math.ceil(remainingMs / 60_000));
              sendNotification(
                `Circle reminder: ${p.label}`,
                `${pendingNames.join(', ')} haven't checked off ${p.label} yet (${minsLeft} min left).`
              );
            }
          }
        }
      }
    }
  }, [
    now,
    times,
    prayerEndTimes,
    notificationsEnabled,
    notifyAtStart,
    notifySelfBeforeEnd,
    selfBeforeEndMins,
    notifyCircleBeforeEnd,
    circleBeforeEndMins,
    checked,
    members,
    session?.user?.id,
    todayKey,
    locationConfig.label,
  ]);

  const loadLocalHistory = () => {
    const map = new Map<string, Record<PrayerKey, boolean>>();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('prayer-log-')) {
        const date = k.replace('prayer-log-', '');
        try {
          const parsed = JSON.parse(localStorage.getItem(k) || '{}');
          map.set(date, { ...emptyChecks(), ...parsed });
        } catch {
          // ignore malformed entry
        }
      }
    }
    const rows: DayHistory[] = Array.from(map.entries())
      .map(([date, completed]) => ({ date, completed }))
      .sort((a, b) => b.date.localeCompare(a.date));
    setHistory(rows);
  };

  const loadHistory = async () => {
    if (!session?.user) {
      loadLocalHistory();
      return;
    }

    const { data } = await supabase
      .from('prayer_logs')
      .select('prayer_date, prayer_name, status')
      .eq('user_id', session.user.id)
      .order('prayer_date', { ascending: false });

    const map = new Map<string, Record<PrayerKey, boolean>>();
    for (const row of data ?? []) {
      if (row.status !== 'prayed') continue;
      if (!map.has(row.prayer_date)) {
        map.set(row.prayer_date, emptyChecks());
      }
      const entry = map.get(row.prayer_date)!;
      if (row.prayer_name in entry) {
        entry[row.prayer_name as PrayerKey] = true;
      }
    }

    if (!map.has(todayKey)) {
      map.set(todayKey, { ...checked });
    }

    const rows: DayHistory[] = Array.from(map.entries())
      .map(([date, completed]) => ({ date, completed }))
      .sort((a, b) => b.date.localeCompare(a.date));
    setHistory(rows);
  };

  const loadCircleHistory = async (circleId: string) => {
    const { data: memberRows } = await supabase
      .from('circle_members')
      .select('user_id')
      .eq('circle_id', circleId);

    const userIds = (memberRows ?? []).map((m) => m.user_id);
    if (userIds.length === 0) {
      setCircleHistory([]);
      return;
    }

    const [{ data: profiles }, { data: logs }] = await Promise.all([
      supabase.from('profiles').select('id, display_name').in('id', userIds),
      supabase
        .from('prayer_logs')
        .select('user_id, prayer_date, prayer_name, status')
        .in('user_id', userIds)
        .order('prayer_date', { ascending: false }),
    ]);

    const nameMap = new Map<string, string>();
    for (const p of profiles ?? []) nameMap.set(p.id, p.display_name || 'Member');

    const dateSet = new Set<string>([todayKey]);
    const dataMap = new Map<string, Map<string, Record<PrayerKey, boolean>>>();

    for (const log of logs ?? []) {
      if (log.status !== 'prayed') continue;
      dateSet.add(log.prayer_date);
      if (!dataMap.has(log.prayer_date)) {
        dataMap.set(log.prayer_date, new Map());
      }
      const byUser = dataMap.get(log.prayer_date)!;
      if (!byUser.has(log.user_id)) {
        byUser.set(log.user_id, emptyChecks());
      }
      const entry = byUser.get(log.user_id)!;
      if (log.prayer_name in entry) {
        entry[log.prayer_name as PrayerKey] = true;
      }
    }

    const sortedDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
    const rows: CircleDayHistory[] = sortedDates.map((date) => {
      const byUser = dataMap.get(date);
      return {
        date,
        members: userIds.map((uid) => {
          const completed = byUser?.get(uid) ?? emptyChecks();
          return {
            user_id: uid,
            display_name: nameMap.get(uid) || 'Member',
            count: Object.values(completed).filter(Boolean).length,
            completed,
          };
        }),
      };
    });

    setCircleHistory(rows);
  };

  // Sync today's logs from Supabase when signed in (or when day changes)
  useEffect(() => {
    if (!session?.user) {
      loadLocalHistory();
      return;
    }
    const userId = session.user.id;

    (async () => {
      const { data } = await supabase
        .from('prayer_logs')
        .select('prayer_name, status')
        .eq('user_id', userId)
        .eq('prayer_date', todayKey);

      const next = emptyChecks();
      for (const row of data ?? []) {
        if (row.status === 'prayed' && row.prayer_name in next) {
          next[row.prayer_name as PrayerKey] = true;
        }
      }
      setChecked(next);
    })();

    loadCircles(userId);
    loadHistory();
  }, [session, todayKey]);

  useEffect(() => {
    if (tab === 'history') {
      loadHistory();
      if (selectedCircleId && session?.user) {
        loadCircleHistory(selectedCircleId);
      }
    }
  }, [tab, historyScope, selectedCircleId, checked, todayKey]);

  useEffect(() => {
    if (!selectedCircleId) {
      setMembers([]);
      setCircleHistory([]);
      return;
    }
    loadCircleMembers(selectedCircleId);
    if (tab === 'history' && historyScope === 'circle') {
      loadCircleHistory(selectedCircleId);
    }
  }, [selectedCircleId, todayKey, checked]);

  const nextPrayerInfo = useMemo(() => {
    for (const p of PRAYERS) {
      const t = times[p.key];
      if (t.getTime() > now.getTime()) {
        const diffSec = Math.floor((t.getTime() - now.getTime()) / 1000);
        const h = Math.floor(diffSec / 3600);
        const m = Math.floor((diffSec % 3600) / 60);
        const s = diffSec % 60;
        return {
          key: p.key,
          label: p.label,
          time: t,
          countdown: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
        };
      }
    }
    return null;
  }, [times, now]);

  const formatTime = (date: Date) =>
    date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const formatDayLabel = (dateStr: string) => {
    if (dateStr === todayKey) return 'Today';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setSettingsNotice('Geolocation is not supported on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: SavedLocation = {
          mode: 'gps',
          label: 'GPS location',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setLocationConfig(next);
        setCustomCityLabel(next.label);
        setCustomLat(next.lat.toFixed(4));
        setCustomLng(next.lng.toFixed(4));
        setSettingsNotice('Updated to GPS location.');
      },
      () => {
        setLocationConfig((prev) => ({ ...prev, label: 'Location denied' }));
        setSettingsNotice('GPS permission denied. You can choose a location below.');
      }
    );
  };

  const saveCustomLocation = (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = Number(customLat);
    const lngNum = Number(customLng);
    if (
      Number.isNaN(latNum) ||
      Number.isNaN(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      setSettingsNotice('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    const label = customCityLabel.trim() || `${latNum.toFixed(2)}, ${lngNum.toFixed(2)}`;
    setLocationConfig({
      mode: 'custom',
      label,
      lat: latNum,
      lng: lngNum,
    });
    setSettingsNotice(`Location set to ${label}.`);
  };

  const toggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      setSettingsNotice('Prayer notifications disabled.');
      return;
    }

    if (typeof Notification === 'undefined') {
      setNotificationStatus('Not supported on this device');
      setSettingsNotice('Notifications are not supported in this browser.');
      return;
    }

    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setNotificationStatus('Permission granted');
        setNotificationsEnabled(true);
        setSettingsNotice('Prayer notifications enabled.');
      } else {
        setNotificationStatus(
          perm === 'denied' ? 'Blocked in browser settings' : 'Permission not granted'
        );
        setSettingsNotice('Notification permission was not granted.');
      }
      return;
    }

    if (Notification.permission === 'granted') {
      setNotificationStatus('Permission granted');
      setNotificationsEnabled(true);
      setSettingsNotice('Prayer notifications enabled.');
    } else {
      setNotificationStatus('Blocked in browser settings');
      setSettingsNotice('Enable notifications for this site in your browser/OS settings first.');
    }
  };

  const togglePrayer = async (key: PrayerKey) => {
    const isFuture = times[key].getTime() > now.getTime();
    if (isFuture && !travellerMode && !checked[key]) {
      setSettingsNotice(
        `${key[0].toUpperCase() + key.slice(1)} hasn't started yet. Enable Traveller Mode in Settings to check it off early.`
      );
      return;
    }

    setSettingsNotice('');
    const nextVal = !checked[key];
    setChecked((prev) => ({ ...prev, [key]: nextVal }));

    if (!session?.user) return;
    if (nextVal) {
      await supabase.from('prayer_logs').upsert(
        {
          user_id: session.user.id,
          prayer_date: todayKey,
          prayer_name: key,
          status: 'prayed',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,prayer_date,prayer_name' }
      );
    } else {
      await supabase
        .from('prayer_logs')
        .delete()
        .eq('user_id', session.user.id)
        .eq('prayer_date', todayKey)
        .eq('prayer_name', key);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage('');
    if (authMode === 'signup') {
      const chosenName = displayName.trim() || email.split('@')[0];
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: chosenName },
        },
      });
      if (error) {
        setAuthMessage(error.message);
        return;
      }
      if (data.user) {
        await supabase.from('profiles').upsert({
          id: data.user.id,
          display_name: chosenName,
          updated_at: new Date().toISOString(),
        });
      }
      setAuthMessage(
        data.session
          ? 'Account created!'
          : 'Check your email to confirm your account, then sign in.'
      );
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setAuthMessage(error.message);
    }
  };

  const loadCircles = async (userId: string) => {
    const { data: memberships } = await supabase
      .from('circle_members')
      .select('circle_id')
      .eq('user_id', userId);

    const ids = (memberships ?? []).map((m) => m.circle_id);
    if (ids.length === 0) {
      setCircles([]);
      setSelectedCircleId(null);
      return;
    }

    const { data: circleRows } = await supabase
      .from('circles')
      .select('id, name, invite_code, created_by')
      .in('id', ids);

    const list = (circleRows ?? []) as CircleInfo[];
    setCircles(list);
    if (list.length > 0 && !selectedCircleId) {
      setSelectedCircleId(list[0].id);
    }
  };

  const loadCircleMembers = async (circleId: string) => {
    const { data: memberRows } = await supabase
      .from('circle_members')
      .select('user_id')
      .eq('circle_id', circleId);

    const userIds = (memberRows ?? []).map((m) => m.user_id);
    if (userIds.length === 0) {
      setMembers([]);
      return;
    }

    const [{ data: profiles }, { data: logs }] = await Promise.all([
      supabase.from('profiles').select('id, display_name').in('id', userIds),
      supabase
        .from('prayer_logs')
        .select('user_id, prayer_name, status')
        .in('user_id', userIds)
        .eq('prayer_date', todayKey),
    ]);

    const nameMap = new Map<string, string>();
    for (const p of profiles ?? []) nameMap.set(p.id, p.display_name);

    const progressMap = new Map<string, Record<PrayerKey, boolean>>();
    for (const uid of userIds) progressMap.set(uid, emptyChecks());

    for (const log of logs ?? []) {
      const entry = progressMap.get(log.user_id);
      if (entry && log.status === 'prayed' && log.prayer_name in entry) {
        entry[log.prayer_name as PrayerKey] = true;
      }
    }

    setMembers(
      userIds.map((uid) => ({
        user_id: uid,
        display_name: nameMap.get(uid) || 'Member',
        completed: progressMap.get(uid) ?? emptyChecks(),
      }))
    );
  };

  // Realtime updates for prayer_logs
  useEffect(() => {
    if (!session?.user) return;

    const channel = supabase
      .channel('prayer-logs-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'prayer_logs' },
        () => {
          if (selectedCircleId) {
            loadCircleMembers(selectedCircleId);
            if (tab === 'history' && historyScope === 'circle') {
              loadCircleHistory(selectedCircleId);
            }
          }
          if (tab === 'history' && historyScope === 'me') {
            loadHistory();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, selectedCircleId, todayKey, tab, historyScope]);

  const createCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user || !newCircleName.trim()) return;
    setCircleMessage('');

    const code = makeInviteCode();
    const { data: created, error } = await supabase
      .from('circles')
      .insert({
        name: newCircleName.trim(),
        invite_code: code,
        created_by: session.user.id,
      })
      .select('id, name, invite_code, created_by')
      .single();

    if (error || !created) {
      setCircleMessage(error?.message || 'Could not create circle.');
      return;
    }

    await supabase.from('circle_members').insert({
      circle_id: created.id,
      user_id: session.user.id,
    });

    setNewCircleName('');
    setCircleMessage(`Circle created! Share code: ${created.invite_code}`);
    await loadCircles(session.user.id);
    setSelectedCircleId(created.id);
  };

  const joinCircle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user || !joinCode.trim()) return;
    setCircleMessage('');

    const { data: found, error } = await supabase
      .from('circles')
      .select('id, name, invite_code')
      .eq('invite_code', joinCode.trim().toUpperCase())
      .single();

    if (error || !found) {
      setCircleMessage('No circle found with that invite code.');
      return;
    }

    const { error: joinErr } = await supabase.from('circle_members').insert({
      circle_id: found.id,
      user_id: session.user.id,
    });

    if (joinErr && !joinErr.message.toLowerCase().includes('duplicate')) {
      setCircleMessage(joinErr.message);
      return;
    }

    setJoinCode('');
    setCircleMessage(`Joined ${found.name}!`);
    await loadCircles(session.user.id);
    setSelectedCircleId(found.id);
  };

  const removeMember = async (circleId: string, userIdToRemove: string) => {
    if (selectedCircle?.created_by !== session?.user?.id) return;
    setCircleMessage('');

    const { data, error } = await supabase
      .from('circle_members')
      .delete()
      .eq('circle_id', circleId)
      .eq('user_id', userIdToRemove)
      .select('user_id');

    if (error) {
      setCircleMessage(`Remove failed: ${error.message}`);
      return;
    }

    if (!data || data.length === 0) {
      setCircleMessage('Could not remove member (check circle_members DELETE policy in Supabase).');
      return;
    }

    setCircleMessage('Member removed.');
    await loadCircleMembers(circleId);
  };

  const completedCount = Object.values(checked).filter(Boolean).length;
  const progressPct = (completedCount / 5) * 100;
  const selectedCircle = circles.find((c) => c.id === selectedCircleId) ?? null;

  const isMidnight = appearance === 'midnight';
  const pageBackground = isMidnight
    ? '#05070c'
    : 'radial-gradient(circle at top, #132a2e 0%, #090d16 55%)';
  const surfaceBg = isMidnight ? '#0b0f17' : 'rgba(15,23,42,0.92)';
  const cardBg = isMidnight ? '#0e131d' : 'rgba(255,255,255,0.04)';

  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    background: '#0f172a',
    color: '#f8fafc',
    border: '1px solid #334155',
    borderRadius: '10px',
    padding: '10px 12px',
    fontSize: '14px',
  };

  const miniNumberStyle: React.CSSProperties = {
    width: '62px',
    background: '#0f172a',
    color: '#f8fafc',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '4px 6px',
    fontSize: '12px',
    textAlign: 'center',
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: pageBackground,
        color: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        padding: '24px 16px 40px',
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Header */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '8px',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 700, letterSpacing: '-0.02em' }}>
              Prayer Circles
            </h1>
            <p style={{ margin: '4px 0 0', color: '#94a3b8', fontSize: '13px' }}>
              {todayKey} · {locationConfig.label}
              {travellerMode ? ' · Traveller' : ''}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={() => {
                setShowCirclesPanel((prev) => !prev);
                setShowSettingsPanel(false);
              }}
              style={{
                background: showCirclesPanel ? '#10b981' : 'rgba(255,255,255,0.06)',
                color: showCirclesPanel ? '#022c22' : '#e2e8f0',
                border: showCirclesPanel
                  ? '1px solid #10b981'
                  : '1px solid rgba(255,255,255,0.16)',
                borderRadius: '10px',
                padding: '7px 10px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {selectedCircle ? selectedCircle.name : 'Circles'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowSettingsPanel((prev) => !prev);
                setShowCirclesPanel(false);
              }}
              style={{
                background: showSettingsPanel ? '#10b981' : 'rgba(255,255,255,0.06)',
                color: showSettingsPanel ? '#022c22' : '#e2e8f0',
                border: showSettingsPanel
                  ? '1px solid #10b981'
                  : '1px solid rgba(255,255,255,0.16)',
                borderRadius: '10px',
                padding: '7px 10px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Settings
            </button>
          </div>
        </header>

        {/* Settings Panel */}
        {showSettingsPanel && (
          <div
            style={{
              background: surfaceBg,
              border: '1px solid rgba(52,211,153,0.25)',
              borderRadius: '16px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <strong style={{ fontSize: '15px' }}>Settings</strong>

            {/* Traveller Mode */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                padding: '10px 12px',
                borderRadius: '12px',
                background: 'rgba(255,255,255,0.04)',
              }}
            >
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600 }}>Traveller Mode</div>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                  Allow checking off future prayers before their time starts
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTravellerMode((prev) => !prev)}
                style={{
                  background: travellerMode ? '#10b981' : '#1e293b',
                  color: travellerMode ? '#022c22' : '#cbd5e1',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '999px',
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {travellerMode ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Appearance */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ fontSize: '12px', color: '#94a3b8' }}>Appearance</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                {(['emerald', 'midnight'] as AppearanceMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setAppearance(mode)}
                    style={{
                      padding: '8px',
                      borderRadius: '10px',
                      border: appearance === mode ? '1px solid #34d399' : '1px solid #334155',
                      background: appearance === mode ? 'rgba(16,185,129,0.2)' : '#111827',
                      color: '#f8fafc',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {mode === 'emerald' ? 'Emerald Dark' : 'Midnight OLED'}
                  </button>
                ))}
              </div>
            </div>

            {/* Notifications */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                padding: '12px',
                borderRadius: '12px',
                background: 'rgba(255,255,255,0.04)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600 }}>Notifications</div>
                  <div style={{ fontSize: '11px', color: '#94a3b8' }}>{notificationStatus}</div>
                </div>
                <button
                  type="button"
                  onClick={toggleNotifications}
                  style={{
                    background: notificationsEnabled ? '#10b981' : '#1e293b',
                    color: notificationsEnabled ? '#022c22' : '#cbd5e1',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '999px',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {notificationsEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              {notificationsEnabled && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    paddingTop: '8px',
                    borderTop: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  {/* 1. At prayer start */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '12px', color: '#e2e8f0' }}>When prayer starts</span>
                    <button
                      type="button"
                      onClick={() => setNotifyAtStart((prev) => !prev)}
                      style={{
                        background: notifyAtStart ? '#10b981' : '#1e293b',
                        color: notifyAtStart ? '#022c22' : '#cbd5e1',
                        border: 'none',
                        borderRadius: '999px',
                        padding: '4px 10px',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {notifyAtStart ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* 2. Before prayer window ends (self) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '12px', color: '#e2e8f0' }}>
                        Remind me before prayer ends
                      </span>
                      <button
                        type="button"
                        onClick={() => setNotifySelfBeforeEnd((prev) => !prev)}
                        style={{
                          background: notifySelfBeforeEnd ? '#10b981' : '#1e293b',
                          color: notifySelfBeforeEnd ? '#022c22' : '#cbd5e1',
                          border: 'none',
                          borderRadius: '999px',
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {notifySelfBeforeEnd ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    {notifySelfBeforeEnd && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#94a3b8' }}>
                        <span>Notify</span>
                        <input
                          type="number"
                          min={1}
                          max={240}
                          value={selfBeforeEndMins}
                          onChange={(e) => setSelfBeforeEndMins(Math.max(1, Number(e.target.value) || 1))}
                          style={miniNumberStyle}
                        />
                        <span>min before window ends</span>
                      </div>
                    )}
                  </div>

                  {/* 3. Before prayer window ends (circle members) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '12px', color: '#e2e8f0' }}>
                        Remind if circle hasn't prayed
                      </span>
                      <button
                        type="button"
                        onClick={() => setNotifyCircleBeforeEnd((prev) => !prev)}
                        style={{
                          background: notifyCircleBeforeEnd ? '#10b981' : '#1e293b',
                          color: notifyCircleBeforeEnd ? '#022c22' : '#cbd5e1',
                          border: 'none',
                          borderRadius: '999px',
                          padding: '4px 10px',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {notifyCircleBeforeEnd ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    {notifyCircleBeforeEnd && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#94a3b8' }}>
                        <span>Notify</span>
                        <input
                          type="number"
                          min={1}
                          max={240}
                          value={circleBeforeEndMins}
                          onChange={(e) => setCircleBeforeEndMins(Math.max(1, Number(e.target.value) || 1))}
                          style={miniNumberStyle}
                        />
                        <span>min before window ends</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Location: GPS or Custom */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: '#94a3b8' }}>Location</span>
                <button
                  type="button"
                  onClick={useMyLocation}
                  style={{
                    background: 'rgba(52,211,153,0.14)',
                    color: '#34d399',
                    border: '1px solid rgba(52,211,153,0.35)',
                    borderRadius: '8px',
                    padding: '4px 10px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Use GPS
                </button>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {PRESET_CITIES.map((city) => (
                  <button
                    key={city.label}
                    type="button"
                    onClick={() => {
                      setLocationConfig({
                        mode: 'custom',
                        label: city.label,
                        lat: city.lat,
                        lng: city.lng,
                      });
                      setCustomCityLabel(city.label);
                      setCustomLat(String(city.lat));
                      setCustomLng(String(city.lng));
                      setSettingsNotice(`Location set to ${city.label}.`);
                    }}
                    style={{
                      padding: '5px 9px',
                      borderRadius: '999px',
                      border:
                        locationConfig.label === city.label
                          ? '1px solid #34d399'
                          : '1px solid #334155',
                      background:
                        locationConfig.label === city.label
                          ? 'rgba(16,185,129,0.2)'
                          : '#111827',
                      color: '#e2e8f0',
                      fontSize: '11px',
                      cursor: 'pointer',
                    }}
                  >
                    {city.label}
                  </button>
                ))}
              </div>

              <form onSubmit={saveCustomLocation} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <input
                  style={inputStyle}
                  placeholder="Custom city / label"
                  value={customCityLabel}
                  onChange={(e) => setCustomCityLabel(e.target.value)}
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                  <input
                    style={inputStyle}
                    placeholder="Latitude"
                    value={customLat}
                    onChange={(e) => setCustomLat(e.target.value)}
                  />
                  <input
                    style={inputStyle}
                    placeholder="Longitude"
                    value={customLng}
                    onChange={(e) => setCustomLng(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  style={{
                    background: '#1e293b',
                    color: '#34d399',
                    border: '1px solid rgba(52,211,153,0.35)',
                    borderRadius: '10px',
                    padding: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Save Location
                </button>
              </form>
            </div>

            {settingsNotice && (
              <p style={{ margin: 0, fontSize: '12px', color: '#6ee7b7' }}>{settingsNotice}</p>
            )}
          </div>
        )}

        {/* Collapsible Circles Management Panel */}
        {showCirclesPanel && (
          <div
            style={{
              background: surfaceBg,
              border: '1px solid rgba(52,211,153,0.25)',
              borderRadius: '16px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            {!session ? (
              <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <strong style={{ fontSize: '15px' }}>
                  {authMode === 'signin' ? 'Sign in to join Circles' : 'Create your account'}
                </strong>
                {authMode === 'signup' && (
                  <input
                    style={inputStyle}
                    placeholder="Display name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                )}
                <input
                  style={inputStyle}
                  type="email"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <input
                  style={inputStyle}
                  type="password"
                  placeholder="Password (min 6 chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="submit"
                  style={{
                    background: '#10b981',
                    color: '#022c22',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '10px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {authMode === 'signin' ? 'Sign in' : 'Sign up'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
                    setAuthMessage('');
                  }}
                  style={{
                    background: 'transparent',
                    color: '#94a3b8',
                    border: 'none',
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  {authMode === 'signin'
                    ? 'Need an account? Sign up'
                    : 'Already have an account? Sign in'}
                </button>
                {authMessage && (
                  <p style={{ margin: 0, fontSize: '13px', color: '#6ee7b7' }}>{authMessage}</p>
                )}
              </form>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '12px',
                    color: '#94a3b8',
                  }}
                >
                  <span>{session.user.email}</span>
                  <button
                    type="button"
                    onClick={() => supabase.auth.signOut()}
                    style={{
                      background: 'transparent',
                      color: '#f87171',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '12px',
                    }}
                  >
                    Sign out
                  </button>
                </div>

                {/* Create Circle */}
                <form onSubmit={createCircle} style={{ display: 'flex', gap: '8px' }}>
                  <input
                    style={inputStyle}
                    placeholder="New circle name"
                    value={newCircleName}
                    onChange={(e) => setNewCircleName(e.target.value)}
                  />
                  <button
                    type="submit"
                    style={{
                      background: '#10b981',
                      color: '#022c22',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '0 14px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Create
                  </button>
                </form>

                {/* Join Circle */}
                <form onSubmit={joinCircle} style={{ display: 'flex', gap: '8px' }}>
                  <input
                    style={inputStyle}
                    placeholder="Enter invite code"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                  />
                  <button
                    type="submit"
                    style={{
                      background: '#1e293b',
                      color: '#34d399',
                      border: '1px solid rgba(52,211,153,0.35)',
                      borderRadius: '10px',
                      padding: '0 14px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Join
                  </button>
                </form>

                {circleMessage && (
                  <p style={{ margin: 0, fontSize: '12px', color: '#6ee7b7' }}>{circleMessage}</p>
                )}

                {/* Circle Selector */}
                {circles.length > 0 && (
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {circles.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCircleId(c.id)}
                        style={{
                          padding: '5px 11px',
                          borderRadius: '999px',
                          border:
                            selectedCircleId === c.id
                              ? '1px solid #34d399'
                              : '1px solid #334155',
                          background:
                            selectedCircleId === c.id ? 'rgba(16,185,129,0.2)' : '#111827',
                          color: '#f8fafc',
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* Active Circle Members */}
                {selectedCircle && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '12px',
                      }}
                    >
                      <strong style={{ color: '#e2e8f0' }}>{selectedCircle.name}</strong>
                      <span style={{ color: '#34d399', fontFamily: 'monospace' }}>
                        Code: {selectedCircle.invite_code}
                      </span>
                    </div>
                    {members.map((m) => {
                      const count = Object.values(m.completed).filter(Boolean).length;
                      return (
                        <div
                          key={m.user_id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            background: 'rgba(255,255,255,0.04)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span
                              style={{
                                width: '24px',
                                height: '24px',
                                borderRadius: '50%',
                                background: '#10b981',
                                color: '#022c22',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '12px',
                                fontWeight: 700,
                              }}
                            >
                              {getInitial(m.display_name)}
                            </span>
                            <span style={{ fontSize: '13px', fontWeight: 600 }}>
                              {m.display_name}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span
                              style={{
                                fontSize: '12px',
                                color: '#a7f3d0',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {count}/5
                            </span>
                            {selectedCircle.created_by === session?.user?.id &&
                              m.user_id !== session?.user?.id && (
                                <button
                                  type="button"
                                  onClick={() => removeMember(selectedCircle.id, m.user_id)}
                                  aria-label={`Remove ${m.display_name}`}
                                  title="Remove member"
                                  style={{
                                    background: 'rgba(248,113,113,0.12)',
                                    color: '#f87171',
                                    border: '1px solid rgba(248,113,113,0.3)',
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    fontSize: '16px',
                                    lineHeight: 1,
                                    minWidth: '30px',
                                    minHeight: '30px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    touchAction: 'manipulation',
                                  }}
                                >
                                  ×
                                </button>
                              )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Main Tab Bar (Today & History) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            background: 'rgba(255,255,255,0.05)',
            padding: '4px',
            borderRadius: '12px',
          }}
        >
          {(['today', 'history'] as TabKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              style={{
                padding: '8px',
                borderRadius: '9px',
                border: 'none',
                background: tab === key ? '#10b981' : 'transparent',
                color: tab === key ? '#022c22' : '#cbd5e1',
                fontWeight: 600,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              {key === 'today' ? 'Today' : 'History'}
            </button>
          ))}
        </div>

        {tab === 'today' ? (
          <>
            {/* Next Prayer Hero Card */}
            <div
              style={{
                background: isMidnight
                  ? 'linear-gradient(135deg, #09261e 0%, #0b0f17 100%)'
                  : 'linear-gradient(135deg, #065f46 0%, #0f172a 100%)',
                border: '1px solid rgba(52,211,153,0.25)',
                borderRadius: '20px',
                padding: '20px',
                boxShadow: '0 12px 30px rgba(0,0,0,0.35)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div
                    style={{
                      fontSize: '12px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: '#a7f3d0',
                    }}
                  >
                    {nextPrayerInfo ? 'Next Prayer' : 'All prayers passed today'}
                  </div>
                  <div style={{ fontSize: '30px', fontWeight: 700, marginTop: '4px' }}>
                    {nextPrayerInfo ? nextPrayerInfo.label : 'Done'}
                  </div>
                </div>
                {nextPrayerInfo && (
                  <div style={{ textAlign: 'right' }}>
                    <div
                      style={{
                        fontSize: '22px',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatTime(nextPrayerInfo.time)}
                    </div>
                    <div
                      style={{
                        fontSize: '13px',
                        color: '#6ee7b7',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      in {nextPrayerInfo.countdown}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ marginTop: '18px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '12px',
                    color: '#cbd5e1',
                    marginBottom: '6px',
                  }}
                >
                  <span>Daily Progress</span>
                  <span>{completedCount} / 5 completed</span>
                </div>
                <div
                  style={{
                    height: '8px',
                    borderRadius: '999px',
                    background: 'rgba(255,255,255,0.1)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${progressPct}%`,
                      height: '100%',
                      background: '#34d399',
                      borderRadius: '999px',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Method Selector */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '12px',
                color: '#94a3b8',
              }}
            >
              <span>Calculation method</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as MethodKey)}
                style={{
                  background: '#111827',
                  color: '#f8fafc',
                  border: '1px solid #334155',
                  borderRadius: '8px',
                  padding: '5px 8px',
                  fontSize: '12px',
                }}
              >
                {Object.entries(METHODS).map(([key, item]) => (
                  <option key={key} value={key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            {settingsNotice && !showSettingsPanel && (
              <p style={{ margin: 0, fontSize: '12px', color: '#fbbf24' }}>{settingsNotice}</p>
            )}

            {/* Prayer List with Future Lock & Circle Member Initial Badges */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {PRAYERS.map(({ key, label, arabic }) => {
                const isDone = checked[key];
                const prayerTime = times[key];
                const isFuture = prayerTime.getTime() > now.getTime();
                const isLocked = isFuture && !travellerMode && !isDone;
                const isNext = nextPrayerInfo?.key === key;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => togglePrayer(key)}
                    aria-disabled={isLocked}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '15px 16px',
                      borderRadius: '14px',
                      border: isDone
                        ? '1px solid #10b981'
                        : isNext
                        ? '1px solid #34d399'
                        : '1px solid rgba(255,255,255,0.08)',
                      background: isDone
                        ? 'rgba(16,185,129,0.16)'
                        : isNext
                        ? 'rgba(52,211,153,0.08)'
                        : cardBg,
                      color: '#f8fafc',
                      cursor: isLocked ? 'not-allowed' : 'pointer',
                      opacity: isLocked ? 0.62 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span
                        style={{
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: isDone ? '#10b981' : 'transparent',
                          border: isDone ? '1px solid #10b981' : '1px solid #64748b',
                          color: isDone ? '#022c22' : 'transparent',
                          flexShrink: 0,
                        }}
                      >
                        ✓
                      </span>
                      <div style={{ textAlign: 'left' }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <span style={{ fontSize: '15px', fontWeight: 600 }}>{label}</span>
                          {isNext && !isDone && (
                            <span
                              style={{
                                fontSize: '10px',
                                color: '#34d399',
                                textTransform: 'uppercase',
                              }}
                            >
                              Next
                            </span>
                          )}
                          {isLocked && (
                            <span
                              style={{
                                fontSize: '10px',
                                color: '#94a3b8',
                                textTransform: 'uppercase',
                              }}
                            >
                              Upcoming
                            </span>
                          )}
                          {members.length > 0 && (
                            <div style={{ display: 'inline-flex', gap: '3px', marginLeft: '4px' }}>
                              {members.map((m) => {
                                const memberDone = m.completed[key];
                                const prayerPassed = prayerTime.getTime() < now.getTime();
                                const isMissed = !memberDone && prayerPassed;

                                return (
                                  <span
                                    key={m.user_id}
                                    title={`${m.display_name}: ${
                                      memberDone ? 'Prayed' : isMissed ? 'Missed' : 'Not yet'
                                    }`}
                                    style={{
                                      width: '18px',
                                      height: '18px',
                                      borderRadius: '50%',
                                      fontSize: '10px',
                                      fontWeight: 700,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      background: memberDone
                                        ? '#10b981'
                                        : isMissed
                                        ? 'rgba(239,68,68,0.25)'
                                        : 'rgba(51,65,85,0.7)',
                                      color: memberDone
                                        ? '#022c22'
                                        : isMissed
                                        ? '#fca5a5'
                                        : '#94a3b8',
                                      border: memberDone
                                        ? '1px solid #34d399'
                                        : isMissed
                                        ? '1px solid #ef4444'
                                        : '1px solid rgba(148,163,184,0.25)',
                                    }}
                                  >
                                    {getInitial(m.display_name)}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                          {arabic} · ends {formatTime(prayerEndTimes[key])}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '15px',
                        fontWeight: 600,
                        color: isDone ? '#a7f3d0' : '#e2e8f0',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatTime(prayerTime)}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div
            style={{
              background: cardBg,
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: '16px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            {/* Me / Circle Scope Toggle */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>History</strong>
              <div
                style={{
                  display: 'inline-flex',
                  background: 'rgba(255,255,255,0.06)',
                  padding: '3px',
                  borderRadius: '9px',
                  gap: '3px',
                }}
              >
                {(['me', 'circle'] as HistoryScope[]).map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => setHistoryScope(scope)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '7px',
                      border: 'none',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: historyScope === scope ? '#10b981' : 'transparent',
                      color: historyScope === scope ? '#022c22' : '#cbd5e1',
                    }}
                  >
                    {scope === 'me' ? 'Me' : 'Circle'}
                  </button>
                ))}
              </div>
            </div>

            {historyScope === 'me' ? (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr repeat(5, 22px) 34px',
                    gap: '6px',
                    alignItems: 'center',
                    fontSize: '11px',
                    color: '#94a3b8',
                    padding: '0 8px',
                    textAlign: 'center',
                  }}
                >
                  <span style={{ textAlign: 'left' }}>Date</span>
                  {PRAYERS.map((p) => (
                    <span key={p.key} title={p.label}>
                      {p.label[0]}
                    </span>
                  ))}
                  <span style={{ textAlign: 'right' }}>Total</span>
                </div>

                {history.length === 0 ? (
                  <p style={{ margin: '8px 0', fontSize: '13px', color: '#94a3b8' }}>
                    No saved days yet. Check off prayers on the Today tab and they will appear here.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {history.map((day) => {
                      const count = Object.values(day.completed).filter(Boolean).length;
                      return (
                        <div
                          key={day.date}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr repeat(5, 22px) 34px',
                            gap: '6px',
                            alignItems: 'center',
                            padding: '10px 8px',
                            borderRadius: '10px',
                            background:
                              day.date === todayKey
                                ? 'rgba(16,185,129,0.12)'
                                : 'rgba(15,23,42,0.8)',
                            border:
                              day.date === todayKey
                                ? '1px solid rgba(52,211,153,0.35)'
                                : '1px solid transparent',
                          }}
                        >
                          <div>
                            <div style={{ fontSize: '13px', fontWeight: 600 }}>
                              {formatDayLabel(day.date)}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>{day.date}</div>
                          </div>
                          {PRAYERS.map(({ key, label }) => (
                            <span
                              key={key}
                              title={`${label}: ${day.completed[key] ? 'Prayed' : 'Missed'}`}
                              style={{
                                width: '14px',
                                height: '14px',
                                borderRadius: '50%',
                                margin: '0 auto',
                                background: day.completed[key] ? '#10b981' : '#334155',
                              }}
                            />
                          ))}
                          <span
                            style={{
                              fontSize: '13px',
                              color: count === 5 ? '#34d399' : '#a7f3d0',
                              fontWeight: 600,
                              textAlign: 'right',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {count}/5
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : !selectedCircle ? (
              <p style={{ margin: '8px 0', fontSize: '13px', color: '#94a3b8' }}>
                Tap <strong>Circles</strong> in the top-right to sign in and join a circle first.
              </p>
            ) : circleHistory.length === 0 ? (
              <p style={{ margin: '8px 0', fontSize: '13px', color: '#94a3b8' }}>
                No circle history yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                  Showing history for{' '}
                  <strong style={{ color: '#e2e8f0' }}>{selectedCircle.name}</strong>
                </div>
                {circleHistory.map((day) => (
                  <div
                    key={day.date}
                    style={{
                      padding: '10px',
                      borderRadius: '12px',
                      background:
                        day.date === todayKey ? 'rgba(16,185,129,0.12)' : 'rgba(15,23,42,0.8)',
                      border:
                        day.date === todayKey
                          ? '1px solid rgba(52,211,153,0.35)'
                          : '1px solid transparent',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <strong style={{ fontSize: '13px' }}>{formatDayLabel(day.date)}</strong>
                      <span style={{ fontSize: '11px', color: '#64748b' }}>{day.date}</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {day.members.map((m) => (
                        <div
                          key={m.user_id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: '12px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span
                              style={{
                                width: '20px',
                                height: '20px',
                                borderRadius: '50%',
                                background: m.count === 5 ? '#10b981' : '#334155',
                                color: m.count === 5 ? '#022c22' : '#e2e8f0',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '10px',
                                fontWeight: 700,
                              }}
                            >
                              {getInitial(m.display_name)}
                            </span>
                            <span>{m.display_name}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <div style={{ display: 'flex', gap: '3px' }}>
                              {PRAYERS.map(({ key }) => (
                                <span
                                  key={key}
                                  style={{
                                    width: '8px',
                                    height: '8px',
                                    borderRadius: '50%',
                                    background: m.completed[key] ? '#10b981' : '#334155',
                                  }}
                                />
                              ))}
                            </div>
                            <span
                              style={{ color: '#a7f3d0', fontVariantNumeric: 'tabular-nums' }}
                            >
                              {m.count}/5
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
