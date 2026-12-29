import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Coordinates,
  CalculationMethod,
  PrayerTimes,
  Qibla,
  type CalculationParameters,
} from 'adhan';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import {
  isNativeAndroid,
  getNativeNotificationStatus,
  requestNativeNotificationPermissions,
  scheduleNativePrayerAlerts,
  showNativeNotification,
  checkForApkUpdate,
  openExternalUrl,
  registerAndroidPushToken,
  type ApkUpdateInfo,
} from './nativeBridge';

type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
type PrayerStatus = 'none' | 'prayed' | 'late';
type PrayerNameLang = 'en' | 'tr';
type MethodKey = 'Turkey' | 'MWL' | 'ISNA' | 'UmmAlQura';
type TabKey = 'today' | 'history' | 'more';
type MoreTool = 'menu' | 'qibla' | 'tasbih' | 'goal';
type SettingsFolder = 'menu' | 'account' | 'appearance' | 'prayer' | 'notifications' | 'location';
type HistoryScope = 'me' | 'circle';
type GoalMode = 'count' | 'specific';
type ThemeMode =
  | 'emerald'
  | 'midnight'
  | 'slate'
  | 'sandstone'
  | 'crimson'
  | 'forest'
  | 'indigo';
type AccentKey =
  | 'emerald'
  | 'sky'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'teal'
  | 'coral'
  | 'lime';
type DensityMode = 'comfortable' | 'compact';
type ClockFormat = '24h' | '12h';
type RadiusMode = 'sharp' | 'rounded' | 'soft';
type LocationMode = 'gps' | 'custom';

type PersonalGoalConfig = {
  mode: GoalMode;
  targetCount: number;
  selectedPrayers: PrayerKey[];
};

type CircleInfo = {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
};

type MemberSchedule = {
  method: MethodKey;
  lat: number;
  lng: number;
};

type MemberProgress = {
  user_id: string;
  display_name: string;
  avatar_url?: string | null;
  completed: Record<PrayerKey, PrayerStatus>;
  traveller_mode: boolean;
  menstrual_mode: boolean;
  schedule?: MemberSchedule;
  goal?: PersonalGoalConfig;
};

type DayHistory = {
  date: string;
  completed: Record<PrayerKey, PrayerStatus>;
};

type CircleDayHistory = {
  date: string;
  members: {
    user_id: string;
    display_name: string;
    avatar_url?: string | null;
    count: number;
    completed: Record<PrayerKey, PrayerStatus>;
    traveller_mode: boolean;
    menstrual_mode: boolean;
  }[];
};

type SavedLocation = {
  mode: LocationMode;
  label: string;
  lat: number;
  lng: number;
};

type NudgeTarget = {
  prayerKey: PrayerKey;
  prayerLabel: string;
  member: MemberProgress;
};

const THEMES: Record<
  ThemeMode,
  { label: string; bg: string; heroEnd: string; surface: string; card: string; border: string }
> = {
  emerald: {
    label: 'Emerald Dark',
    bg: 'radial-gradient(circle at top, #132a2e 0%, #090d16 58%)',
    heroEnd: '#0f172a',
    surface: 'rgba(15,23,42,0.97)',
    card: 'rgba(255,255,255,0.05)',
    border: 'rgba(255,255,255,0.1)',
  },
  midnight: {
    label: 'Midnight OLED',
    bg: '#04060a',
    heroEnd: '#080c14',
    surface: '#0a0e17',
    card: '#0e1420',
    border: 'rgba(255,255,255,0.08)',
  },
  slate: {
    label: 'Slate Dusk',
    bg: 'radial-gradient(circle at top, #1e293b 0%, #0b1120 62%)',
    heroEnd: '#0f172a',
    surface: 'rgba(15,23,42,0.97)',
    card: 'rgba(30,41,59,0.5)',
    border: 'rgba(148,163,184,0.18)',
  },
  sandstone: {
    label: 'Sandstone',
    bg: 'radial-gradient(circle at top, #2c2119 0%, #100c0a 60%)',
    heroEnd: '#1c1512',
    surface: 'rgba(28,21,18,0.97)',
    card: 'rgba(255,247,237,0.05)',
    border: 'rgba(253,186,116,0.16)',
  },
  crimson: {
    label: 'Crimson Night',
    bg: 'radial-gradient(circle at top, #31121b 0%, #0c070b 60%)',
    heroEnd: '#1b0b12',
    surface: 'rgba(26,11,17,0.97)',
    card: 'rgba(255,228,235,0.05)',
    border: 'rgba(251,113,133,0.18)',
  },
  forest: {
    label: 'Deep Forest',
    bg: 'radial-gradient(circle at top, #0f291e 0%, #060d0a 62%)',
    heroEnd: '#0b1a14',
    surface: 'rgba(10,25,19,0.97)',
    card: 'rgba(209,250,229,0.05)',
    border: 'rgba(52,211,153,0.16)',
  },
  indigo: {
    label: 'Indigo Vault',
    bg: 'radial-gradient(circle at top, #1d1b4b 0%, #070814 60%)',
    heroEnd: '#11132b',
    surface: 'rgba(16,18,40,0.97)',
    card: 'rgba(224,231,255,0.05)',
    border: 'rgba(129,140,248,0.2)',
  },
};

const ACCENTS: Record<
  AccentKey,
  {
    label: string;
    primary: string;
    bright: string;
    softText: string;
    ink: string;
    heroStart: string;
    tintBg: string;
    tintBorder: string;
  }
> = {
  emerald: {
    label: 'Emerald',
    primary: '#10b981',
    bright: '#34d399',
    softText: '#a7f3d0',
    ink: '#022c22',
    heroStart: '#065f46',
    tintBg: 'rgba(16,185,129,0.16)',
    tintBorder: 'rgba(52,211,153,0.35)',
  },
  sky: {
    label: 'Sky',
    primary: '#0ea5e9',
    bright: '#38bdf8',
    softText: '#bae6fd',
    ink: '#082f49',
    heroStart: '#0369a1',
    tintBg: 'rgba(14,165,233,0.16)',
    tintBorder: 'rgba(56,189,248,0.35)',
  },
  amber: {
    label: 'Amber',
    primary: '#f59e0b',
    bright: '#fbbf24',
    softText: '#fde68a',
    ink: '#451a03',
    heroStart: '#b45309',
    tintBg: 'rgba(245,158,11,0.16)',
    tintBorder: 'rgba(251,191,36,0.35)',
  },
  rose: {
    label: 'Rose',
    primary: '#f43f5e',
    bright: '#fb7185',
    softText: '#fecdd3',
    ink: '#4c0519',
    heroStart: '#be123c',
    tintBg: 'rgba(244,63,94,0.16)',
    tintBorder: 'rgba(251,113,133,0.35)',
  },
  violet: {
    label: 'Violet',
    primary: '#8b5cf6',
    bright: '#a78bfa',
    softText: '#ddd6fe',
    ink: '#2e1065',
    heroStart: '#5b21b6',
    tintBg: 'rgba(139,92,246,0.16)',
    tintBorder: 'rgba(167,139,250,0.35)',
  },
  teal: {
    label: 'Teal',
    primary: '#14b8a6',
    bright: '#2dd4bf',
    softText: '#99f6e4',
    ink: '#042f2e',
    heroStart: '#0f766e',
    tintBg: 'rgba(20,184,166,0.16)',
    tintBorder: 'rgba(45,212,191,0.35)',
  },
  coral: {
    label: 'Coral',
    primary: '#f97316',
    bright: '#fb923c',
    softText: '#fed7aa',
    ink: '#431407',
    heroStart: '#c2410c',
    tintBg: 'rgba(249,115,22,0.16)',
    tintBorder: 'rgba(251,146,60,0.35)',
  },
  lime: {
    label: 'Lime',
    primary: '#84cc16',
    bright: '#a3e635',
    softText: '#ecfccb',
    ink: '#1a2e05',
    heroStart: '#4d7c0f',
    tintBg: 'rgba(132,204,22,0.16)',
    tintBorder: 'rgba(163,230,53,0.35)',
  },
};

const PRESET_CITIES: { label: string; lat: number; lng: number }[] = [
  { label: 'The Hague', lat: 52.0705, lng: 4.3007 },
  { label: 'Amsterdam', lat: 52.3676, lng: 4.9041 },
  { label: 'Rotterdam', lat: 51.9244, lng: 4.4777 },
  { label: 'Utrecht', lat: 52.0907, lng: 5.1214 },
  { label: 'Mecca', lat: 21.4225, lng: 39.8262 },
  { label: 'Istanbul', lat: 41.0082, lng: 28.9784 },
];

const PRAYER_KEYS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

const PRAYERS: { key: PrayerKey; arabic: string }[] = [
  { key: 'fajr', arabic: 'الفجر' },
  { key: 'dhuhr', arabic: 'الظهر' },
  { key: 'asr', arabic: 'العصر' },
  { key: 'maghrib', arabic: 'المغرب' },
  { key: 'isha', arabic: 'العشاء' },
];

const PRAYER_LABELS: Record<PrayerNameLang, Record<PrayerKey, string>> = {
  en: {
    fajr: 'Fajr',
    dhuhr: 'Dhuhr',
    asr: 'Asr',
    maghrib: 'Maghrib',
    isha: 'Isha',
  },
  tr: {
    fajr: 'Sabah',
    dhuhr: 'Oğlen',
    asr: 'İkindi',
    maghrib: 'Akşam',
    isha: 'Yatsı',
  },
};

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

const DEFAULT_GOAL: PersonalGoalConfig = {
  mode: 'count',
  targetCount: 5,
  selectedPrayers: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'],
};

const emptyStatuses = (): Record<PrayerKey, PrayerStatus> => ({
  fajr: 'none',
  dhuhr: 'none',
  asr: 'none',
  maghrib: 'none',
  isha: 'none',
});

function parseStatusMap(raw: unknown): Record<PrayerKey, PrayerStatus> {
  const base = emptyStatuses();
  if (!raw || typeof raw !== 'object') return base;
  for (const key of PRAYER_KEYS) {
    const val = (raw as Record<string, unknown>)[key];
    if (val === true || val === 'prayed') base[key] = 'prayed';
    else if (val === 'late') base[key] = 'late';
    else base[key] = 'none';
  }
  return base;
}

const isCompletedStatus = (s: PrayerStatus) => s === 'prayed' || s === 'late';

const countCompleted = (map: Record<PrayerKey, PrayerStatus>) =>
  PRAYER_KEYS.filter((k) => isCompletedStatus(map[k])).length;

function getGoalProgressFor(map: Record<PrayerKey, PrayerStatus>, goal: PersonalGoalConfig) {
  if (goal.mode === 'specific') {
    const targets = goal.selectedPrayers;
    if (targets.length === 0) {
      return { done: 0, total: 0, pct: 0, met: false };
    }
    const done = targets.filter((k) => isCompletedStatus(map[k])).length;
    return {
      done,
      total: targets.length,
      pct: Math.min(100, (done / targets.length) * 100),
      met: done >= targets.length,
    };
  }
  const done = countCompleted(map);
  const total = Math.max(1, goal.targetCount);
  return {
    done,
    total,
    pct: Math.min(100, (done / total) * 100),
    met: done >= total,
  };
}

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

function TurkishFlagIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.72)}
      viewBox="0 0 28 20"
      aria-hidden="true"
      style={{ borderRadius: '2px', flexShrink: 0, display: 'inline-block' }}
    >
      <rect width="28" height="20" fill="#e30a17" />
      <circle cx="10.2" cy="10" r="4.4" fill="#ffffff" />
      <circle cx="11.5" cy="10" r="3.5" fill="#e30a17" />
      <polygon
        points="16.2,10 14.3,10.6 15.5,9 15.5,11 14.3,9.4"
        fill="#ffffff"
      />
    </svg>
  );
}

function getPrayerEndTimesForSchedule(
  schedule: MemberSchedule,
  refDate: Date
): Record<PrayerKey, Date> {
  const validMethod: MethodKey = METHODS[schedule.method] ? schedule.method : 'Turkey';
  const coords = new Coordinates(schedule.lat, schedule.lng);
  const todayTimes = new PrayerTimes(coords, refDate, METHODS[validMethod].create());
  const tomorrow = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate() + 1);
  const tomorrowTimes = new PrayerTimes(coords, tomorrow, METHODS[validMethod].create());

  return {
    fajr: todayTimes.sunrise,
    dhuhr: todayTimes.asr,
    asr: todayTimes.maghrib,
    maghrib: todayTimes.isha,
    isha: tomorrowTimes.fajr,
  };
}

async function compressAvatarToBlob(file: File, maxSize = 256): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return await new Promise<Blob>((resolve) => {
    canvas.toBlob((blob) => resolve(blob || file), 'image/jpeg', 0.85);
  });
}

function Avatar({
  name,
  src,
  size,
  bg,
  color,
  border,
}: {
  name: string;
  src?: string | null;
  size: number;
  bg: string;
  color: string;
  border?: string;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: 0,
          border: border || '1px solid rgba(255,255,255,0.2)',
          display: 'inline-block',
        }}
      />
    );
  }
  return (
    <span
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '50%',
        background: bg,
        color,
        border: border || 'none',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size <= 20 ? '10px' : '12px',
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      {getInitial(name)}
    </span>
  );
}

const DEFAULT_LOCATION: SavedLocation = {
  mode: 'gps',
  label: 'The Hague (default)',
  lat: 52.0705,
  lng: 4.3007,
};

export default function App() {
  const nativeAndroid = isNativeAndroid();

  const [tab, setTab] = useState<TabKey>('today');
  const [moreTool, setMoreTool] = useState<MoreTool>('menu');
  const [historyScope, setHistoryScope] = useState<HistoryScope>('me');
  const [showCirclesSheet, setShowCirclesSheet] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [settingsFolder, setSettingsFolder] = useState<SettingsFolder>('menu');
  const [nudgeTarget, setNudgeTarget] = useState<NudgeTarget | null>(null);
  const [sendingNudge, setSendingNudge] = useState(false);
  const [apkUpdate, setApkUpdate] = useState<ApkUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckStatus, setUpdateCheckStatus] = useState('');

  const [confirmUncheckKey, setConfirmUncheckKey] = useState<PrayerKey | null>(null);
  const [confirmLateCheckKey, setConfirmLateCheckKey] = useState<PrayerKey | null>(null);

  const [now, setNow] = useState(() => new Date());
  const todayKey = getLocalDateKey(now);
  const yesterdayKey = getLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const [dateOffset, setDateOffset] = useState<0 | -1>(0);
  const [showYesterdayOption, setShowYesterdayOption] = useState(false);
  const activeDateKey = dateOffset === -1 ? yesterdayKey : todayKey;
  const isViewingYesterday = dateOffset === -1;
  const storageKey = `prayer-log-${activeDateKey}`;

  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3200);
  };

  // Profile picture & username
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => {
    return localStorage.getItem('prayer-avatar-url');
  });
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingUsername, setSavingUsername] = useState(false);

  // Appearance settings
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('prayer-theme') as ThemeMode | null;
    return saved && THEMES[saved] ? saved : 'emerald';
  });
  const [accent, setAccent] = useState<AccentKey>(() => {
    const saved = localStorage.getItem('prayer-accent') as AccentKey | null;
    return saved && ACCENTS[saved] ? saved : 'emerald';
  });
  const [density, setDensity] = useState<DensityMode>(() => {
    return localStorage.getItem('prayer-density') === 'compact' ? 'compact' : 'comfortable';
  });
  const [clockFormat, setClockFormat] = useState<ClockFormat>(() => {
    return localStorage.getItem('prayer-clock-format') === '12h' ? '12h' : '24h';
  });
  const [prayerNameLang, setPrayerNameLang] = useState<PrayerNameLang>(() => {
    return localStorage.getItem('prayer-name-lang') === 'tr' ? 'tr' : 'en';
  });
  const [radiusMode, setRadiusMode] = useState<RadiusMode>(() => {
    const saved = localStorage.getItem('prayer-radius-mode') as RadiusMode | null;
    return saved === 'sharp' || saved === 'soft' ? saved : 'rounded';
  });

  // Personal Goal
  const [personalGoal, setPersonalGoal] = useState<PersonalGoalConfig>(() => {
    try {
      const saved = localStorage.getItem('prayer-personal-goal');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<PersonalGoalConfig>;
        const mode: GoalMode = parsed.mode === 'specific' ? 'specific' : 'count';
        const targetCount =
          typeof parsed.targetCount === 'number' && parsed.targetCount >= 1 && parsed.targetCount <= 5
            ? parsed.targetCount
            : 5;
        const selectedPrayers = Array.isArray(parsed.selectedPrayers)
          ? parsed.selectedPrayers.filter((k): k is PrayerKey => PRAYER_KEYS.includes(k as PrayerKey))
          : DEFAULT_GOAL.selectedPrayers;
        return { mode, targetCount, selectedPrayers };
      }
    } catch {
      // ignore malformed goal
    }
    return DEFAULT_GOAL;
  });

  // Notification settings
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
  const [notifyCircleMissed, setNotifyCircleMissed] = useState<boolean>(() => {
    return localStorage.getItem('prayer-notify-missed') === 'true';
  });
  const [notificationStatus, setNotificationStatus] = useState<string>(() => {
    if (nativeAndroid) return 'Checking Android permission...';
    if (typeof Notification === 'undefined') return 'Not supported on this device';
    if (Notification.permission === 'granted') return 'Permission granted';
    if (Notification.permission === 'denied') return 'Blocked in browser settings';
    return 'Permission not requested yet';
  });

  // Modes
  const [travellerMode, setTravellerMode] = useState<boolean>(() => {
    return localStorage.getItem(`prayer-traveller-mode-${getLocalDateKey(new Date())}`) === 'true';
  });
  const [menstrualMode, setMenstrualMode] = useState<boolean>(() => {
    return localStorage.getItem(`prayer-menstrual-mode-${getLocalDateKey(new Date())}`) === 'true';
  });

  // Tasbih
  const [tasbihCount, setTasbihCount] = useState<number>(() => {
    const n = Number(localStorage.getItem('prayer-tasbih-count'));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  const [tasbihTarget, setTasbihTarget] = useState<number>(() => {
    const n = Number(localStorage.getItem('prayer-tasbih-target'));
    return Number.isFinite(n) && n >= 0 ? n : 33;
  });
  const [tasbihLabel, setTasbihLabel] = useState<string>(() => {
    return localStorage.getItem('prayer-tasbih-label') || 'SubhanAllah';
  });

  // Qibla compass
  const [deviceHeading, setDeviceHeading] = useState<number | null>(null);
  const [compassError, setCompassError] = useState('');
  const [compassActive, setCompassActive] = useState(false);
  const smoothedHeadingRef = useRef<number | null>(null);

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

  const [checked, setChecked] = useState<Record<PrayerKey, PrayerStatus>>(() => {
    try {
      const saved = localStorage.getItem(`prayer-log-${getLocalDateKey(new Date())}`);
      return saved ? parseStatusMap(JSON.parse(saved)) : emptyStatuses();
    } catch {
      return emptyStatuses();
    }
  });

  // Auth & Circles state
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(() => {
    return localStorage.getItem('prayer-display-name') || '';
  });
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
  const [expandedHistoryMonths, setExpandedHistoryMonths] = useState<Record<string, boolean>>({});
  const [showAllHistoryRows, setShowAllHistoryRows] = useState(false);

  const notifiedRef = useRef<Set<string>>(new Set());
  const seenNudgeIdsRef = useRef<Set<string>>(new Set());

  const getPrayerLabel = (key: PrayerKey) => PRAYER_LABELS[prayerNameLang][key];

  const qiblaBearing = useMemo(
    () => Qibla(new Coordinates(locationConfig.lat, locationConfig.lng)),
    [locationConfig.lat, locationConfig.lng]
  );

  const isStandaloneIosHint = useMemo(() => {
    if (nativeAndroid || typeof window === 'undefined') return false;
    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    return isIos && !standalone;
  }, [nativeAndroid]);

  // Sync notification status on native Android
  useEffect(() => {
    if (!nativeAndroid) return;
    getNativeNotificationStatus()
      .then((status) => setNotificationStatus(status.statusText))
      .catch(() => setNotificationStatus('Android notifications ready'));
  }, [nativeAndroid, notificationsEnabled]);

  // Check for newer APK release on Android
  useEffect(() => {
    if (!nativeAndroid) return;
    let cancelled = false;
    checkForApkUpdate()
      .then((info) => {
        if (!cancelled && info) setApkUpdate(info);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nativeAndroid]);

  // Persist appearance, goal & settings
  useEffect(() => localStorage.setItem('prayer-theme', theme), [theme]);
  useEffect(() => localStorage.setItem('prayer-accent', accent), [accent]);
  useEffect(() => localStorage.setItem('prayer-density', density), [density]);
  useEffect(() => localStorage.setItem('prayer-clock-format', clockFormat), [clockFormat]);
  useEffect(() => localStorage.setItem('prayer-name-lang', prayerNameLang), [prayerNameLang]);
  useEffect(() => localStorage.setItem('prayer-radius-mode', radiusMode), [radiusMode]);
  useEffect(() => localStorage.setItem('prayer-tasbih-count', String(tasbihCount)), [tasbihCount]);
  useEffect(() => localStorage.setItem('prayer-tasbih-target', String(tasbihTarget)), [tasbihTarget]);
  useEffect(() => localStorage.setItem('prayer-tasbih-label', tasbihLabel), [tasbihLabel]);
  useEffect(() => localStorage.setItem('prayer-notifications', String(notificationsEnabled)), [notificationsEnabled]);
  useEffect(() => localStorage.setItem('prayer-notify-start', String(notifyAtStart)), [notifyAtStart]);
  useEffect(() => localStorage.setItem('prayer-notify-self-before-end', String(notifySelfBeforeEnd)), [notifySelfBeforeEnd]);
  useEffect(() => localStorage.setItem('prayer-self-before-end-mins', String(selfBeforeEndMins)), [selfBeforeEndMins]);
  useEffect(() => localStorage.setItem('prayer-notify-circle-before-end', String(notifyCircleBeforeEnd)), [notifyCircleBeforeEnd]);
  useEffect(() => localStorage.setItem('prayer-circle-before-end-mins', String(circleBeforeEndMins)), [circleBeforeEndMins]);
  useEffect(() => localStorage.setItem('prayer-notify-missed', String(notifyCircleMissed)), [notifyCircleMissed]);

  useEffect(() => {
    localStorage.setItem('prayer-personal-goal', JSON.stringify(personalGoal));
    if (!session?.user) return;
    (async () => {
      await supabase.from('personal_goals').upsert(
        {
          user_id: session.user.id,
          mode: personalGoal.mode,
          target_count: personalGoal.targetCount,
          selected_prayers: personalGoal.selectedPrayers,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (selectedCircleId) loadCircleMembers(selectedCircleId);
    })();
  }, [personalGoal, session?.user?.id]);

  useEffect(() => {
    localStorage.setItem(`prayer-traveller-mode-${todayKey}`, String(travellerMode));
    if (!session?.user) return;
    (async () => {
      await supabase.from('traveller_days').upsert(
        {
          user_id: session.user.id,
          prayer_date: todayKey,
          enabled: travellerMode,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,prayer_date' }
      );
      if (selectedCircleId) loadCircleMembers(selectedCircleId);
    })();
  }, [travellerMode, todayKey, session?.user?.id]);

  useEffect(() => {
    localStorage.setItem(`prayer-menstrual-mode-${todayKey}`, String(menstrualMode));
    if (!session?.user) return;
    (async () => {
      await supabase.from('menstrual_days').upsert(
        {
          user_id: session.user.id,
          prayer_date: todayKey,
          enabled: menstrualMode,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,prayer_date' }
      );
      if (selectedCircleId) loadCircleMembers(selectedCircleId);
    })();
  }, [menstrualMode, todayKey, session?.user?.id]);

  useEffect(() => {
    localStorage.setItem('prayer-location', JSON.stringify(locationConfig));
  }, [locationConfig]);

  useEffect(() => {
    localStorage.setItem('prayer-method', method);
  }, [method]);

  useEffect(() => {
    if (!session?.user) return;
    (async () => {
      await supabase.from('prayer_schedules').upsert(
        {
          user_id: session.user.id,
          prayer_date: todayKey,
          method,
          lat: locationConfig.lat,
          lng: locationConfig.lng,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,prayer_date' }
      );
      if (selectedCircleId) loadCircleMembers(selectedCircleId);
    })();
  }, [method, locationConfig.lat, locationConfig.lng, todayKey, session?.user?.id]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setChecked(saved ? parseStatusMap(JSON.parse(saved)) : emptyStatuses());
    } catch {
      setChecked(emptyStatuses());
    }
    setTravellerMode(localStorage.getItem(`prayer-traveller-mode-${activeDateKey}`) === 'true');
    setMenstrualMode(localStorage.getItem(`prayer-menstrual-mode-${activeDateKey}`) === 'true');
  }, [storageKey, todayKey]);

  useEffect(() => {
    let cancelled = false;
    const base = (() => {
      try {
        const saved = localStorage.getItem(storageKey);
        return saved ? parseStatusMap(JSON.parse(saved)) : emptyStatuses();
      } catch {
        return emptyStatuses();
      }
    })();
    setChecked(base);

    if (!session?.user) return;
    (async function fetchActiveDayLogs() {
      const { data } = await supabase
        .from('prayer_logs')
        .select('prayer_name, status')
        .eq('user_id', session.user.id)
        .eq('prayer_date', activeDateKey);
      if (cancelled) return;
      const next = emptyStatuses();
      for (const row of data ?? []) {
        if (row.prayer_name && row.status) {
          next[row.prayer_name as PrayerKey] = row.status as PrayerStatus;
        }
      }
      setChecked(next);
      localStorage.setItem(storageKey, JSON.stringify(next));
    })();
    return () => { cancelled = true; };
  }, [activeDateKey, storageKey, session?.user?.id]);

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(checked));
  }, [checked, storageKey]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
        if (selectedCircleId) loadCircleMembers(selectedCircleId);
      }
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [selectedCircleId]);

  useEffect(() => {
    if (!compassActive) {
      smoothedHeadingRef.current = null;
      return;
    }

    const pushHeading = (rawHeading: number) => {
      const normalized = ((rawHeading % 360) + 360) % 360;
      const prev = smoothedHeadingRef.current;

      if (prev === null) {
        smoothedHeadingRef.current = normalized;
        setDeviceHeading(normalized);
        return;
      }

      let delta = normalized - prev;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;

      if (Math.abs(delta) < 1.5) return;

      const alpha = Math.abs(delta) > 45 ? 0.45 : 0.25;
      const next = prev + delta * alpha;
      smoothedHeadingRef.current = next;
      setDeviceHeading(((next % 360) + 360) % 360);
    };

    let sawAbsolute = false;

    const handleOrientation = (event: DeviceOrientationEvent, isAbsoluteEvent: boolean) => {
      const webkitHeading = (
        event as DeviceOrientationEvent & { webkitCompassHeading?: number }
      ).webkitCompassHeading;

      if (typeof webkitHeading === 'number' && !Number.isNaN(webkitHeading)) {
        pushHeading(webkitHeading);
        return;
      }

      if (typeof event.alpha !== 'number' || Number.isNaN(event.alpha)) return;

      if (isAbsoluteEvent) {
        sawAbsolute = true;
        pushHeading((360 - event.alpha) % 360);
      } else if (!sawAbsolute) {
        pushHeading((360 - event.alpha) % 360);
      }
    };

    const onAbs = (e: Event) => handleOrientation(e as DeviceOrientationEvent, true);
    const onRel = (e: Event) => handleOrientation(e as DeviceOrientationEvent, false);

    window.addEventListener('deviceorientationabsolute', onAbs, true);
    window.addEventListener('deviceorientation', onRel, true);

    return () => {
      window.removeEventListener('deviceorientationabsolute', onAbs, true);
      window.removeEventListener('deviceorientation', onRel, true);
    };
  }, [compassActive]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    registerAndroidPushToken(userId).catch((err) => {
      console.error('Failed to register push token:', err);
    });
  }, [session?.user?.id]);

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

  // Schedule native Android LocalNotifications whenever prayer times/settings change
  useEffect(() => {
    if (!nativeAndroid || !notificationsEnabled) return;
    const scheduleItems = PRAYERS.map((p, idx) => ({
      id: 1000 + idx,
      title: `${getPrayerLabel(p.key)} time`,
      body: `It's time for ${getPrayerLabel(p.key)} (${p.arabic}) in · {locationConfig.label}.`,
      at: times[p.key],
    }));
    scheduleNativePrayerAlerts(scheduleItems, notifyAtStart).catch(() => {});
  }, [nativeAndroid, notificationsEnabled, notifyAtStart, times, locationConfig.label, prayerNameLang]);

  // Lightweight incoming nudge check on mount & resume
  useEffect(() => {
    if (!session?.user) return;
    let cancelled = false;

    const checkIncomingNudges = async () => {
      const { data } = await supabase
        .from('prayer_nudges')
        .select('id, prayer_name, created_at')
        .eq('to_user_id', session.user.id)
        .eq('prayer_date', todayKey)
        .order('created_at', { ascending: false })
        .limit(5);

      if (cancelled || !data) return;
      for (const row of data) {
        if (seenNudgeIdsRef.current.has(row.id)) continue;
        seenNudgeIdsRef.current.add(row.id);

        const ageMs = Date.now() - new Date(row.created_at).getTime();
        if (ageMs > 10 * 60_000) continue;

        const key = row.prayer_name as PrayerKey;
        const prayerLabel = key in PRAYER_LABELS[prayerNameLang] ? getPrayerLabel(key) : row.prayer_name;
        const msg = `Circle reminder: time to pray ${prayerLabel}.`;
        showToast(msg);

        if (notificationsEnabled) {
          await showNativeNotification('Prayer Reminder', msg).catch(() => {});
        }
      }
    };

    checkIncomingNudges();
    const onResume = () => {
      if (document.visibilityState === 'visible') checkIncomingNudges();
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [session?.user?.id, todayKey, notificationsEnabled, prayerNameLang]);

  // Client-side / native foreground notifications
  useEffect(() => {
    if (!notificationsEnabled) return;
    if (!nativeAndroid && (typeof Notification === 'undefined' || Notification.permission !== 'granted')) {
      return;
    }

    const sendAlert = (title: string, body: string) => {
      showNativeNotification(title, body).catch(() => {});
    };

    const fallbackSchedule: MemberSchedule = {
      method,
      lat: locationConfig.lat,
      lng: locationConfig.lng,
    };

    for (const p of PRAYERS) {
      const label = getPrayerLabel(p.key);
      const startTime = times[p.key];
      const endTime = prayerEndTimes[p.key];
      const startDiffMs = now.getTime() - startTime.getTime();
      const remainingMs = endTime.getTime() - now.getTime();

      if (!nativeAndroid && notifyAtStart && startDiffMs >= 0 && startDiffMs < 60_000) {
        const key = `${todayKey}-start-${p.key}`;
        if (!notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          sendAlert(
            `${label} time`,
            `It's time for ${label} (${p.arabic}) in · {locationConfig.label}.`
          );
        }
      }

      if (notifySelfBeforeEnd && !isCompletedStatus(checked[p.key]) && selfBeforeEndMins > 0) {
        const thresholdMs = selfBeforeEndMins * 60_000;
        if (remainingMs > 0 && remainingMs <= thresholdMs) {
          const key = `${todayKey}-self-end-${p.key}-${selfBeforeEndMins}`;
          if (!notifiedRef.current.has(key)) {
            notifiedRef.current.add(key);
            const minsLeft = Math.max(1, Math.ceil(remainingMs / 60_000));
            sendAlert(
              `${label} ending soon`,
              `${minsLeft} min left before ${label} ends. Don't forget to pray and check it off!`
            );
          }
        }
      }

      if (notifyCircleBeforeEnd && circleBeforeEndMins > 0 && members.length > 0) {
        const thresholdMs = circleBeforeEndMins * 60_000;
        const pendingNames = members
          .filter((m) => {
            if (
              m.user_id === session?.user?.id ||
              isCompletedStatus(m.completed[p.key]) ||
              m.traveller_mode
            ) {
              return false;
            }
            const memberEnd = getPrayerEndTimesForSchedule(
              m.schedule ?? fallbackSchedule,
              now
            )[p.key];
            const rem = memberEnd.getTime() - now.getTime();
            return rem > 0 && rem <= thresholdMs;
          })
          .map((m) => m.display_name);

        if (pendingNames.length > 0) {
          const key = `${todayKey}-circle-end-${p.key}-${circleBeforeEndMins}`;
          if (!notifiedRef.current.has(key)) {
            notifiedRef.current.add(key);
            sendAlert(
              `Circle reminder: ${label}`,
              `${pendingNames.join(', ')} haven't checked off ${label} yet (≤${circleBeforeEndMins} min left on their schedule).`
            );
          }
        }
      }

      if (notifyCircleMissed && members.length > 0) {
        const missedNames = members
          .filter((m) => {
            if (
              m.user_id === session?.user?.id ||
              isCompletedStatus(m.completed[p.key]) ||
              m.traveller_mode
            ) {
              return false;
            }
            const memberEnd = getPrayerEndTimesForSchedule(
              m.schedule ?? fallbackSchedule,
              now
            )[p.key];
            return now.getTime() >= memberEnd.getTime();
          })
          .map((m) => m.display_name);

        if (missedNames.length > 0) {
          const key = `${todayKey}-missed-${p.key}`;
          const sig = missedNames.slice().sort().join(',');
          const storageKey = 'prayer-circles-missed-sent-v1';
          let sent: Record<string, string> = {};
          try { sent = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch {}
          if (!notifiedRef.current.has(key) && sent[key] !== sig) {
            notifiedRef.current.add(key);
            sent[key] = sig;
            try { localStorage.setItem(storageKey, JSON.stringify(sent)); } catch {}
            sendAlert(
              `Missed ${label}`,
              `${missedNames.join(', ')} missed ${label} before their window ended.`
            );
          }
        }
      }
    }
  }, [
    nativeAndroid,
    now,
    times,
    prayerEndTimes,
    method,
    locationConfig.lat,
    locationConfig.lng,
    locationConfig.label,
    notificationsEnabled,
    notifyAtStart,
    notifySelfBeforeEnd,
    selfBeforeEndMins,
    notifyCircleBeforeEnd,
    circleBeforeEndMins,
    notifyCircleMissed,
    checked,
    members,
    session?.user?.id,
    todayKey,
    prayerNameLang,
  ]);

  const enableCompass = async () => {
    setCompassError('');
    const DeviceOrientationEvt = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    try {
      if (typeof DeviceOrientationEvt?.requestPermission === 'function') {
        const res = await DeviceOrientationEvt.requestPermission();
        if (res !== 'granted') {
          setCompassError('Compass permission denied.');
          return;
        }
      }
      setCompassActive(true);
    } catch {
      setCompassError('Could not access device compass.');
    }
  };

  const sendNudge = async () => {
    if (!session?.user || !selectedCircle || !nudgeTarget) return;
    const cooldownKey = `nudge-${todayKey}-${nudgeTarget.member.user_id}-${nudgeTarget.prayerKey}`;
    const lastSent = Number(localStorage.getItem(cooldownKey) || 0);
    if (Date.now() - lastSent < 15 * 60_000) {
      showToast(
        `Already reminded ${nudgeTarget.member.display_name} about ${nudgeTarget.prayerLabel} recently.`
      );
      setNudgeTarget(null);
      return;
    }

    setSendingNudge(true);
    try {
      const { error } = await supabase.from('prayer_nudges').insert({
        circle_id: selectedCircle.id,
        from_user_id: session.user.id,
        to_user_id: nudgeTarget.member.user_id,
        prayer_name: nudgeTarget.prayerKey,
        prayer_date: todayKey,
      });

      if (error) {
        showToast(`Could not send reminder: ${error.message}`);
        return;
      }

      localStorage.setItem(cooldownKey, String(Date.now()));
      showToast(
        `Reminder sent to ${nudgeTarget.member.display_name} for ${nudgeTarget.prayerLabel}`
      );
      setNudgeTarget(null);
    } finally {
      setSendingNudge(false);
    }
  };

  const saveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextName = displayName.trim();
    if (!nextName) {
      setSettingsNotice('Enter a username.');
      showToast('Enter a username.');
      return;
    }

    setDisplayName(nextName);
    localStorage.setItem('prayer-display-name', nextName);

    if (!session?.user) {
      setSettingsNotice('Username saved locally. Sign in to sync with your circle.');
      showToast('Username saved locally.');
      return;
    }

    setSavingUsername(true);
    setSettingsNotice('');
    try {
      const { error } = await supabase.from('profiles').upsert({
        id: session.user.id,
        display_name: nextName,
        avatar_url: avatarUrl,
        updated_at: new Date().toISOString(),
      });

      if (error) {
        setSettingsNotice(`Username update failed: ${error.message}`);
        showToast(`Username update failed: ${error.message}`);
        return;
      }

      setSettingsNotice('Username updated!');
      showToast('Username updated!');
      if (selectedCircleId) await loadCircleMembers(selectedCircleId);
    } finally {
      setSavingUsername(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSettingsNotice('');

    if (!file.type.startsWith('image/')) {
      setSettingsNotice('Please choose an image file.');
      showToast('Please choose an image file.');
      return;
    }

    setUploadingAvatar(true);
    try {
      const compressed = await compressAvatarToBlob(file, 256);

      if (!session?.user) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          setAvatarUrl(dataUrl);
          localStorage.setItem('prayer-avatar-url', dataUrl);
          setSettingsNotice('Profile picture saved locally. Sign in to sync with your circle.');
          showToast('Saved locally. Sign in to sync.');
        };
        reader.readAsDataURL(compressed);
        return;
      }

      const path = `${session.user.id}/avatar.jpg`;
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(path, compressed, { upsert: true, contentType: 'image/jpeg' });

      if (uploadErr) {
        setSettingsNotice(`Upload failed: ${uploadErr.message}`);
        showToast(`Upload failed: ${uploadErr.message}`);
        return;
      }

      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
      const nextUrl = `${pub.publicUrl}?t=${Date.now()}`;

      const { error: profErr } = await supabase.from('profiles').upsert({
        id: session.user.id,
        display_name: displayName.trim() || session.user.email?.split('@')[0] || 'Member',
        avatar_url: nextUrl,
        updated_at: new Date().toISOString(),
      });

      if (profErr) {
        setSettingsNotice(`Profile update failed: ${profErr.message}`);
        showToast(`Profile update failed: ${profErr.message}`);
        return;
      }

      setAvatarUrl(nextUrl);
      localStorage.setItem('prayer-avatar-url', nextUrl);
      setSettingsNotice('Profile picture updated!');
      showToast('Profile picture updated!');
      if (selectedCircleId) await loadCircleMembers(selectedCircleId);
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const removeAvatar = async () => {
    setSettingsNotice('');
    setAvatarUrl(null);
    localStorage.removeItem('prayer-avatar-url');
    if (session?.user) {
      await supabase
        .from('profiles')
        .update({ avatar_url: null, updated_at: new Date().toISOString() })
        .eq('id', session.user.id);
      if (selectedCircleId) await loadCircleMembers(selectedCircleId);
    }
    setSettingsNotice('Profile picture removed.');
    showToast('Profile picture removed.');
  };

  const loadLocalHistory = () => {
    const map = new Map<string, Record<PrayerKey, PrayerStatus>>();
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('prayer-log-')) {
        const date = k.replace('prayer-log-', '');
        try {
          const parsed = JSON.parse(localStorage.getItem(k) || '{}');
          map.set(date, parseStatusMap(parsed));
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

    const map = new Map<string, Record<PrayerKey, PrayerStatus>>();
    for (const row of data ?? []) {
      if (row.status !== 'prayed' && row.status !== 'late') continue;
      if (!map.has(row.prayer_date)) map.set(row.prayer_date, emptyStatuses());
      const entry = map.get(row.prayer_date)!;
      if (row.prayer_name in entry) {
        entry[row.prayer_name as PrayerKey] = row.status;
      }
    }

    if (!map.has(todayKey)) {
      try {
        const rawToday = localStorage.getItem(`prayer-log-${todayKey}`);
        if (rawToday) map.set(todayKey, parseStatusMap(JSON.parse(rawToday)));
      } catch {
        // ignore malformed entry
      }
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

    const [{ data: profiles }, { data: logs }, { data: travellerRows }, { data: menstrualRows }] =
      await Promise.all([
        supabase.from('profiles').select('id, display_name, avatar_url').in('id', userIds),
        supabase
          .from('prayer_logs')
          .select('user_id, prayer_date, prayer_name, status')
          .in('user_id', userIds)
          .order('prayer_date', { ascending: false }),
        supabase
          .from('traveller_days')
          .select('user_id, prayer_date, enabled')
          .in('user_id', userIds),
        supabase
          .from('menstrual_days')
          .select('user_id, prayer_date, enabled')
          .in('user_id', userIds),
      ]);

    const profileMap = new Map<string, { display_name: string; avatar_url: string | null }>();
    for (const p of profiles ?? []) {
      profileMap.set(p.id, {
        display_name: p.display_name || 'Member',
        avatar_url: p.avatar_url ?? null,
      });
    }

    const travellerMap = new Map<string, boolean>();
    for (const t of travellerRows ?? []) travellerMap.set(`${t.user_id}:${t.prayer_date}`, Boolean(t.enabled));

    const menstrualMap = new Map<string, boolean>();
    for (const m of menstrualRows ?? []) menstrualMap.set(`${m.user_id}:${m.prayer_date}`, Boolean(m.enabled));

    const dateSet = new Set<string>([todayKey]);
    const dataMap = new Map<string, Map<string, Record<PrayerKey, PrayerStatus>>>();

    for (const log of logs ?? []) {
      if (log.status !== 'prayed' && log.status !== 'late') continue;
      dateSet.add(log.prayer_date);
      if (!dataMap.has(log.prayer_date)) dataMap.set(log.prayer_date, new Map());
      const byUser = dataMap.get(log.prayer_date)!;
      if (!byUser.has(log.user_id)) byUser.set(log.user_id, emptyStatuses());
      const entry = byUser.get(log.user_id)!;
      if (log.prayer_name in entry) entry[log.prayer_name as PrayerKey] = log.status;
    }

    const sortedDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
    const rows: CircleDayHistory[] = sortedDates.map((date) => {
      const byUser = dataMap.get(date);
      return {
        date,
        members: userIds.map((uid) => {
          const completed = byUser?.get(uid) ?? emptyStatuses();
          const isTraveller =
            uid === session?.user?.id && date === todayKey
              ? travellerMode
              : Boolean(travellerMap.get(`${uid}:${date}`));
          const isMenstrual =
            uid === session?.user?.id && date === todayKey
              ? menstrualMode
              : Boolean(menstrualMap.get(`${uid}:${date}`));
          const prof = profileMap.get(uid);
          return {
            user_id: uid,
            display_name:
              uid === session?.user?.id
                ? displayName.trim() || prof?.display_name || 'Member'
                : prof?.display_name || 'Member',
            avatar_url: uid === session?.user?.id ? avatarUrl : prof?.avatar_url ?? null,
            count: countCompleted(completed),
            completed,
            traveller_mode: isTraveller,
            menstrual_mode: isMenstrual,
          };
        }),
      };
    });

    setCircleHistory(rows);
  };

  useEffect(() => {
    if (!session?.user) {
      loadLocalHistory();
      return;
    }
    const userId = session.user.id;

    (async () => {
      const [{ data }, { data: travellerRow }, { data: menstrualRow }, { data: profileRow }] =
        await Promise.all([
          supabase
            .from('prayer_logs')
            .select('prayer_name, status')
            .eq('user_id', userId)
            .eq('prayer_date', todayKey),
          supabase
            .from('traveller_days')
            .select('enabled')
            .eq('user_id', userId)
            .eq('prayer_date', todayKey)
            .maybeSingle(),
          supabase
            .from('menstrual_days')
            .select('enabled')
            .eq('user_id', userId)
            .eq('prayer_date', todayKey)
            .maybeSingle(),
          supabase
            .from('profiles')
            .select('display_name, avatar_url')
            .eq('id', userId)
            .maybeSingle(),
        ]);

      const next = emptyStatuses();
      for (const row of data ?? []) {
        if ((row.status === 'prayed' || row.status === 'late') && row.prayer_name in next) {
          next[row.prayer_name as PrayerKey] = row.status;
        }
      }
      setChecked(next);
      if (travellerRow) setTravellerMode(Boolean(travellerRow.enabled));
      if (menstrualRow) setMenstrualMode(Boolean(menstrualRow.enabled));
      if (profileRow) {
        const nextName = profileRow.display_name || localStorage.getItem('prayer-display-name') || '';
        if (nextName) {
          setDisplayName(nextName);
          localStorage.setItem('prayer-display-name', nextName);
        }
        if (profileRow.avatar_url) {
          setAvatarUrl(profileRow.avatar_url);
          localStorage.setItem('prayer-avatar-url', profileRow.avatar_url);
        }
      }
    })();

    loadCircles(userId);
    loadHistory();
  }, [session, todayKey]);

  useEffect(() => {
    if (tab === 'history') {
      loadHistory();
      if (selectedCircleId && session?.user) loadCircleHistory(selectedCircleId);
    }
  }, [tab, historyScope, selectedCircleId, checked, travellerMode, menstrualMode, todayKey, displayName]);

  useEffect(() => {
    if (!selectedCircleId) {
      setMembers([]);
      setCircleHistory([]);
      return;
    }
    loadCircleMembers(selectedCircleId);
    if (tab === 'history' && historyScope === 'circle') loadCircleHistory(selectedCircleId);
  }, [
    selectedCircleId,
    todayKey,
    checked,
    travellerMode,
    menstrualMode,
    method,
    locationConfig.lat,
    locationConfig.lng,
    avatarUrl,
    displayName,
    personalGoal,
  ]);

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
          time: t,
          isTomorrow: false,
          countdown: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
        };
      }
    }
    const fajrTomorrow = tomorrowTimes.fajr;
    const diffSec = Math.max(0, Math.floor((fajrTomorrow.getTime() - now.getTime()) / 1000));
    const h = Math.floor(diffSec / 3600);
    const m = Math.floor((diffSec % 3600) / 60);
    const s = diffSec % 60;
    return {
      key: 'fajr' as PrayerKey,
      time: fajrTomorrow,
      isTomorrow: true,
      countdown: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
    };
  }, [times, tomorrowTimes, now]);

  const formatTime = (date: Date) =>
    date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: clockFormat === '12h',
    });

  const formatDayLabel = (dateStr: string) => {
    if (dateStr === todayKey) return 'Today';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setSettingsNotice('Geolocation is not supported on this device.');
      showToast('Geolocation not supported.');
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
        showToast('Updated to GPS location.');
      },
      () => {
        setLocationConfig((prev) => ({ ...prev, label: 'Location denied' }));
        setSettingsNotice('GPS permission denied. You can choose a location below.');
        showToast('GPS permission denied.');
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
      showToast('Enter valid latitude and longitude.');
      return;
    }
    const label = customCityLabel.trim() || `${latNum.toFixed(2)}, ${lngNum.toFixed(2)}`;
    setLocationConfig({ mode: 'custom', label, lat: latNum, lng: lngNum });
    setSettingsNotice(`Location set to ${label}.`);
    showToast(`Location set to ${label}.`);
  };

  const toggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      setSettingsNotice('Prayer notifications disabled.');
      showToast('Notifications disabled.');
      return;
    }

    if (nativeAndroid) {
      const result = await requestNativeNotificationPermissions();
      setNotificationStatus(result.statusText);
      if (result.granted) {
        setNotificationsEnabled(true);
        setSettingsNotice('Android prayer notifications enabled.');
        showToast('Notifications enabled.');
      } else {
        setSettingsNotice('Notification permission was not granted in Android.');
        showToast('Notification permission not granted.');
      }
      return;
    }

    if (typeof Notification === 'undefined') {
      setNotificationStatus('Not supported on this device');
      setSettingsNotice('Notifications are not supported in this browser.');
      showToast('Notifications unsupported here.');
      return;
    }
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setNotificationStatus('Permission granted');
        setNotificationsEnabled(true);
        setSettingsNotice('Prayer notifications enabled.');
        showToast('Notifications enabled.');
      } else {
        setNotificationStatus(
          perm === 'denied' ? 'Blocked in browser settings' : 'Permission not granted'
        );
        setSettingsNotice('Notification permission was not granted.');
        showToast('Notification permission not granted.');
      }
      return;
    }
    if (Notification.permission === 'granted') {
      setNotificationStatus('Permission granted');
      setNotificationsEnabled(true);
      setSettingsNotice('Prayer notifications enabled.');
      showToast('Notifications enabled.');
    } else {
      setNotificationStatus('Blocked in browser settings');
      setSettingsNotice('Enable notifications for this site in your browser/OS settings first.');
      showToast('Notifications blocked in browser settings.');
    }
  };

  const applyPrayerStatus = async (key: PrayerKey, status: PrayerStatus) => {
    setChecked((prev) => ({ ...prev, [key]: status }));
    if (!session?.user) return;
    if (status === 'none') {
      await supabase
        .from('prayer_logs')
        .delete()
        .eq('user_id', session.user.id)
        .eq('prayer_date', activeDateKey)
        .eq('prayer_name', key);
    } else {
      await supabase.from('prayer_logs').upsert(
        {
          user_id: session.user.id,
          prayer_date: activeDateKey,
          prayer_name: key,
          status,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,prayer_date,prayer_name' }
      );
    }
  };

  const togglePrayer = async (key: PrayerKey) => {
    const current = checked[key];
    const isFuture = times[key].getTime() > now.getTime();
    const isPastWindow = now.getTime() >= prayerEndTimes[key].getTime();

    if (!isViewingYesterday && isFuture && !travellerMode && !isCompletedStatus(current)) {
      const msg = `${getPrayerLabel(key)} hasn't started yet. Enable Traveller Mode in Settings to check it off early.`;
      setSettingsNotice(msg);
      showToast(msg);
      return;
    }

    setSettingsNotice('');

    if (isCompletedStatus(current)) {
      if (isPastWindow) {
        setConfirmUncheckKey(key);
        return;
      }
      await applyPrayerStatus(key, 'none');
      return;
    }

    if (isPastWindow) {
      setConfirmLateCheckKey(key);
      return;
    }

    await applyPrayerStatus(key, 'prayed');
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage('');
    if (authMode === 'signup') {
      const chosenName = displayName.trim() || email.split('@')[0];
      localStorage.setItem('prayer-display-name', chosenName);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: chosenName } },
      });
      if (error) {
        setAuthMessage(error.message);
        return;
      }
      if (data.user) {
        await supabase.from('profiles').upsert({
          id: data.user.id,
          display_name: chosenName,
          avatar_url: avatarUrl,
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
    if (list.length === 0) setSelectedCircleId(null);
    else if (!list.some((c) => c.id === selectedCircleId)) setSelectedCircleId(list[0].id);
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

    const [
      { data: profiles },
      { data: logs },
      { data: travellerRows },
      { data: menstrualRows },
      { data: scheduleRows },
      { data: goalRows },
    ] = await Promise.all([
      supabase.from('profiles').select('id, display_name, avatar_url').in('id', userIds),
      supabase
        .from('prayer_logs')
        .select('user_id, prayer_name, status')
        .in('user_id', userIds)
        .eq('prayer_date', todayKey),
      supabase
        .from('traveller_days')
        .select('user_id, enabled')
        .in('user_id', userIds)
        .eq('prayer_date', todayKey),
      supabase
        .from('menstrual_days')
        .select('user_id, enabled')
        .in('user_id', userIds)
        .eq('prayer_date', todayKey),
      supabase
        .from('prayer_schedules')
        .select('user_id, method, lat, lng')
        .in('user_id', userIds)
        .eq('prayer_date', todayKey),
      supabase
        .from('personal_goals')
        .select('user_id, mode, target_count, selected_prayers')
        .in('user_id', userIds),
    ]);

    const profileMap = new Map<string, { display_name: string; avatar_url: string | null }>();
    for (const p of profiles ?? []) {
      profileMap.set(p.id, {
        display_name: p.display_name || 'Member',
        avatar_url: p.avatar_url ?? null,
      });
    }

    const travellerMap = new Map<string, boolean>();
    for (const t of travellerRows ?? []) travellerMap.set(t.user_id, Boolean(t.enabled));

    const menstrualMap = new Map<string, boolean>();
    for (const m of menstrualRows ?? []) menstrualMap.set(m.user_id, Boolean(m.enabled));

    const scheduleMap = new Map<string, MemberSchedule>();
    for (const s of scheduleRows ?? []) {
      const mKey = (s.method in METHODS ? s.method : 'Turkey') as MethodKey;
      scheduleMap.set(s.user_id, { method: mKey, lat: Number(s.lat), lng: Number(s.lng) });
    }

    const goalMap = new Map<string, PersonalGoalConfig>();
    for (const g of goalRows ?? []) {
      const mode: GoalMode = g.mode === 'specific' ? 'specific' : 'count';
      const targetCount =
        typeof g.target_count === 'number' && g.target_count >= 1 && g.target_count <= 5
          ? g.target_count
          : 5;
      const selectedPrayers = Array.isArray(g.selected_prayers)
        ? g.selected_prayers.filter((k: string): k is PrayerKey =>
            PRAYER_KEYS.includes(k as PrayerKey)
          )
        : DEFAULT_GOAL.selectedPrayers;
      goalMap.set(g.user_id, { mode, targetCount, selectedPrayers });
    }

    const progressMap = new Map<string, Record<PrayerKey, PrayerStatus>>();
    for (const uid of userIds) progressMap.set(uid, emptyStatuses());

    for (const log of logs ?? []) {
      const entry = progressMap.get(log.user_id);
      if (
        entry &&
        (log.status === 'prayed' || log.status === 'late') &&
        log.prayer_name in entry
      ) {
        entry[log.prayer_name as PrayerKey] = log.status;
      }
    }

    setMembers(
      userIds.map((uid) => {
        const prof = profileMap.get(uid);
        return {
          user_id: uid,
          display_name:
            uid === session?.user?.id
              ? displayName.trim() || prof?.display_name || 'Member'
              : prof?.display_name || 'Member',
          avatar_url: uid === session?.user?.id ? avatarUrl : prof?.avatar_url ?? null,
          completed: progressMap.get(uid) ?? emptyStatuses(),
          traveller_mode:
            uid === session?.user?.id ? travellerMode : Boolean(travellerMap.get(uid)),
          menstrual_mode:
            uid === session?.user?.id ? menstrualMode : Boolean(menstrualMap.get(uid)),
          schedule:
            uid === session?.user?.id
              ? { method, lat: locationConfig.lat, lng: locationConfig.lng }
              : scheduleMap.get(uid),
          goal: uid === session?.user?.id ? personalGoal : goalMap.get(uid),
        };
      })
    );
  };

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

  const leaveCircle = async (circleId: string, circleName: string) => {
    if (!session?.user) return;
    if (!window.confirm(`Leave "${circleName}"?`)) return;
    setCircleMessage('');

    const { error } = await supabase
      .from('circle_members')
      .delete()
      .eq('circle_id', circleId)
      .eq('user_id', session.user.id);

    if (error) {
      setCircleMessage(`Could not leave circle: ${error.message}`);
      return;
    }

    const remaining = circles.filter((c) => c.id !== circleId);
    setCircles(remaining);
    setSelectedCircleId(remaining[0]?.id ?? null);
    setMembers([]);
    setCircleHistory([]);
    setCircleMessage('You left the circle.');
    showToast(`Left ${circleName}`);
  };

  const removeMember = async (circleId: string, userIdToRemove: string, memberName: string) => {
    if (selectedCircle?.created_by !== session?.user?.id) return;
    if (!window.confirm(`Remove ${memberName} from this circle?`)) return;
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
    showToast(`Removed ${memberName}`);
    await loadCircleMembers(circleId);
  };

  const completedCount = countCompleted(checked);
  const progressPct = (completedCount / 5) * 100;
  const todayGoalProgress = getGoalProgressFor(checked, personalGoal);
  const selectedCircle = circles.find((c) => c.id === selectedCircleId) ?? null;

  const qiblaDelta =
    deviceHeading === null
      ? qiblaBearing
      : (qiblaBearing - deviceHeading + 360) % 360;
  const isAlignedWithQibla =
    deviceHeading !== null && (qiblaDelta <= 8 || qiblaDelta >= 352);

  const activeTheme = THEMES[theme];
  const activeAccent = ACCENTS[accent];
  const isCompact = density === 'compact';
  const cardRadius = radiusMode === 'sharp' ? '8px' : radiusMode === 'soft' ? '22px' : '15px';
  const cardBg = activeTheme.card;
  const cardBorder = `1px solid ${activeTheme.border}`;

  const touchBtnBase: React.CSSProperties = {
    minHeight: '40px',
    touchAction: 'manipulation',
    WebkitTapHighlightColor: 'transparent',
    cursor: 'pointer',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    background: 'rgba(2,6,23,0.75)',
    color: '#f8fafc',
    border: `1px solid ${activeTheme.border}`,
    borderRadius: '12px',
    padding: '11px 13px',
    fontSize: '16px',
    minHeight: '44px',
  };

  const miniNumberStyle: React.CSSProperties = {
    width: '74px',
    minHeight: '36px',
    background: 'rgba(2,6,23,0.75)',
    color: '#f8fafc',
    border: `1px solid ${activeTheme.border}`,
    borderRadius: '9px',
    padding: '4px 6px',
    fontSize: '16px',
    textAlign: 'center',
  };

  const checkForLatestUpdate = async () => {
    if (!nativeAndroid) {
      const msg = 'APK update checks are only available on Android.';
      setUpdateCheckStatus(msg);
      showToast(msg);
      return;
    }
    setCheckingUpdate(true);
    setUpdateCheckStatus('Checking for newest update...');
    try {
      const info = await checkForApkUpdate();
      if (info) {
        setApkUpdate(info);
        const msg = `Update available: ${info.versionName}`;
        setUpdateCheckStatus(msg);
        showToast(msg);
      } else {
        setApkUpdate(null);
        const msg = 'You are on the newest version.';
        setUpdateCheckStatus(msg);
        showToast(msg);
      }
    } catch {
      const msg = 'Could not check for updates right now.';
      setUpdateCheckStatus(msg);
      showToast(msg);
    } finally {
      setCheckingUpdate(false);
    }
  };
  const openSettings = () => {
    setSettingsFolder('menu');
    setShowSettingsSheet(true);
    setShowCirclesSheet(false);
  };

  const otherMembersWithGoals = members.filter((m) => m.user_id !== session?.user?.id);

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: activeTheme.bg,
        color: '#f8fafc',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        fontSize: '16px',
        paddingTop: 'calc(14px + env(safe-area-inset-top))',
        paddingBottom: 'calc(96px + env(safe-area-inset-bottom))',
        paddingLeft: 'calc(14px + env(safe-area-inset-left))',
        paddingRight: 'calc(14px + env(safe-area-inset-right))',
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '440px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        {/* Sticky Mobile Header */}
        <header
          style={{
            position: 'sticky',
            top: 'calc(env(safe-area-inset-top))',
            zIndex: 20,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: cardRadius,
            background: activeTheme.surface,
            backdropFilter: 'blur(12px)',
            border: `1px solid ${activeTheme.border}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
            <Avatar
              name={displayName || session?.user?.email || 'Me'}
              src={avatarUrl}
              size={32}
              bg={activeAccent.primary}
              color={activeAccent.ink}
            />
            <div style={{ minWidth: 0 }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: '18px',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Prayer Circles
              </h1>
              <p
                style={{
                  margin: '2px 0 0',
                  color: '#94a3b8',
                  fontSize: '11px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {isViewingYesterday ? `Yesterday · ${activeDateKey.slice(5)}` : todayKey} · {locationConfig.label}
                {travellerMode ? '· Traveller' : ''}
                {menstrualMode ? '· Cycle' : ''}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => {
                setShowCirclesSheet(true);
                setShowSettingsSheet(false);
              }}
              style={{
                ...touchBtnBase,
                minHeight: '36px',
                background: showCirclesSheet ? activeAccent.primary : 'rgba(255,255,255,0.06)',
                color: showCirclesSheet ? activeAccent.ink : '#e2e8f0',
                border: showCirclesSheet
                  ? `1px solid ${activeAccent.primary}`
                  : `1px solid ${activeTheme.border}`,
                borderRadius: '11px',
                padding: '0 11px',
                fontSize: '12px',
                fontWeight: 600,
                maxWidth: '114px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {selectedCircle ? selectedCircle.name : 'Circles'}
            </button>
            <button
              type="button"
              onClick={openSettings}
              style={{
                ...touchBtnBase,
                minHeight: '36px',
                background: showSettingsSheet ? activeAccent.primary : 'rgba(255,255,255,0.06)',
                color: showSettingsSheet ? activeAccent.ink : '#e2e8f0',
                border: showSettingsSheet
                  ? `1px solid ${activeAccent.primary}`
                  : `1px solid ${activeTheme.border}`,
                borderRadius: '11px',
                padding: '0 11px',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >Settings
            </button>
          </div>
        </header>

        {apkUpdate && (
          <div
            style={{
              padding: '10px 13px',
              borderRadius: '13px',
              background: activeAccent.tintBg,
              border: `1px solid ${activeAccent.bright}`,
              fontSize: '12px',
              color: '#f8fafc',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <div>
              <strong>Update available</strong> ({apkUpdate.versionName})
            </div>
            <button
              type="button"
              onClick={() => openExternalUrl(apkUpdate.apkUrl)}
              style={{
                ...touchBtnBase,
                minHeight: '32px',
                padding: '0 12px',
                borderRadius: '9px',
                border: 'none',
                background: activeAccent.primary,
                color: activeAccent.ink,
                fontSize: '12px',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              Download APK
            </button>
          </div>
        )}

        {isStandaloneIosHint && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '13px',
              background: activeAccent.tintBg,
              border: `1px solid ${activeAccent.tintBorder}`,
              fontSize: '12px',
              color: activeAccent.softText,
            }}
          >
            iOS tip: Tap <strong>Share → Add to Home Screen</strong> in Safari for full-screen mode.
          </div>
        )}

        {toast && (
          <div
            style={{
              padding: '10px 13px',
              borderRadius: '13px',
              background: activeTheme.surface,
              border: `1px solid ${activeAccent.bright}`,
              fontSize: '12px',
              color: '#f8fafc',
            }}
          >
            {toast}
          </div>
        )}

        {tab === 'today' ? (
          <>
            {/* Hero Card */}
            <div
              style={{
                background: `linear-gradient(135deg, ${activeAccent.heroStart} 0%, ${activeTheme.heroEnd} 100%)`,
                border: `1px solid ${activeAccent.tintBorder}`,
                borderRadius: cardRadius,
                padding: isCompact ? '16px' : '20px',
                boxShadow: '0 14px 32px rgba(0,0,0,0.35)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: activeAccent.softText }}>
                    {nextPrayerInfo.isTomorrow ? 'Next Prayer (Tomorrow)' : 'Next Prayer'}
                  </div>
                  <div style={{ fontSize: isCompact ? '26px' : '30px', fontWeight: 700, marginTop: '3px' }}>
                    {getPrayerLabel(nextPrayerInfo.key)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '21px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {formatTime(nextPrayerInfo.time)}
                  </div>
                  <div style={{ fontSize: '12px', color: activeAccent.softText, fontVariantNumeric: 'tabular-nums' }}>
                    in {nextPrayerInfo.countdown}
                  </div>
                </div>
              </div>

              <div style={{ marginTop: isCompact ? '14px' : '18px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#e2e8f0', marginBottom: '6px' }}>
                  <span>Daily Progress</span>
                  <span>{completedCount} / 5 completed</span>
                </div>
                <div style={{ height: '8px', borderRadius: '999px', background: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${progressPct}%`,
                      height: '100%',
                      background: activeAccent.bright,
                      borderRadius: '999px',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Method Selector */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#94a3b8' }}>
              <span>Calculation method</span>
              <select
                id="calculation-method"
                name="calculationMethod"
                value={method}
                onChange={(e) => setMethod(e.target.value as MethodKey)}
                style={{
                  background: activeTheme.surface,
                  color: '#f8fafc',
                  border: `1px solid ${activeTheme.border}`,
                  borderRadius: '10px',
                  padding: '7px 10px',
                  fontSize: '13px',
                  minHeight: '38px',
                }}
              >
                {Object.entries(METHODS).map(([key, item]) => (
                  <option key={key} value={key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            {settingsNotice && (
              <p style={{ margin: 0, fontSize: '12px', color: '#fbbf24' }}>{settingsNotice}</p>
            )}

            {/* Prayer List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: isCompact ? '7px' : '10px' }}>
              {PRAYERS.map(({ key, arabic }) => {
                const label = getPrayerLabel(key);
                const status = checked[key];
                const isDone = status === 'prayed';
                const isLate = status === 'late';
                const isChecked = isDone || isLate;
                const prayerTime = times[key];
                const isFuture = prayerTime.getTime() > now.getTime();
                const isLocked = isFuture && !travellerMode && !isChecked;
                const isNext = !nextPrayerInfo.isTomorrow && nextPrayerInfo.key === key;

                return (
                  <div
                    key={key}
                    role="button"
                    tabIndex={isLocked ? -1 : 0}
                    onClick={() => togglePrayer(key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        togglePrayer(key);
                      }
                    }}
                    aria-disabled={isLocked}
                    style={{
                      ...touchBtnBase,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      padding: isCompact ? '11px 14px' : '15px 16px',
                      borderRadius: cardRadius,
                      border: isDone
                        ? `1px solid ${activeAccent.primary}`
                        : isLate
                        ? '1px solid #f97316'
                        : isNext
                        ? `1px solid ${activeAccent.bright}`
                        : cardBorder,
                      background: isDone
                        ? activeAccent.tintBg
                        : isLate
                        ? 'rgba(249,115,22,0.14)'
                        : isNext
                        ? 'rgba(255,255,255,0.06)'
                        : cardBg,
                      color: '#f8fafc',
                      cursor: isLocked ? 'not-allowed' : 'pointer',
                      opacity: isLocked ? 0.62 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '11px', minWidth: 0 }}>
                      <span
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: isDone ? activeAccent.primary : isLate ? '#f97316' : 'transparent',
                          border: isDone
                            ? `1px solid ${activeAccent.primary}`
                            : isLate
                            ? '1px solid #f97316'
                            : '1px solid #64748b',
                          color: isDone ? activeAccent.ink : isLate ? '#fff' : 'transparent',
                          flexShrink: 0,
                        }}
                      >
                        ✓
                      </span>
                      <div style={{ textAlign: 'left', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '15px', fontWeight: 600 }}>{label}</span>
                          {isLate && (
                            <span style={{ fontSize: '10px', color: '#fdba74', textTransform: 'uppercase' }}>
                              Late
                            </span>
                          )}
                          {isNext && !isChecked && (
                            <span style={{ fontSize: '10px', color: activeAccent.bright, textTransform: 'uppercase' }}>
                              Next
                            </span>
                          )}
                          {isLocked && (
                            <span style={{ fontSize: '10px', color: '#94a3b8', textTransform: 'uppercase' }}>
                              Upcoming
                            </span>
                          )}
                          {members.length > 0 && (
                            <div style={{ display: 'inline-flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }}>
                              {members.map((m) => {
                                const memberStatus = m.completed[key];
                                const memberDone = memberStatus === 'prayed';
                                const memberLate = memberStatus === 'late';
                                const memberChecked = memberDone || memberLate;
                                const memberEnd = getPrayerEndTimesForSchedule(
                                  m.schedule ?? {
                                    method,
                                    lat: locationConfig.lat,
                                    lng: locationConfig.lng,
                                  },
                                  now
                                )[key];
                                const prayerPassed = now.getTime() >= memberEnd.getTime();
                                const isMenstrualMissed =
                                  !memberChecked && prayerPassed && m.menstrual_mode;
                                const isMissed =
                                  !memberChecked &&
                                  prayerPassed &&
                                  !m.traveller_mode &&
                                  !m.menstrual_mode;
                                const isSelf = m.user_id === session?.user?.id;

                                return (
                                  <button
                                    key={m.user_id}
                                    type="button"
                                    disabled={isSelf}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setNudgeTarget({
                                        prayerKey: key,
                                        prayerLabel: label,
                                        member: m,
                                      });
                                    }}
                                    title={
                                      isSelf
                                        ? `${m.display_name} (you)`
                                        : `Tap to remind ${m.display_name} about ${label}`
                                    }
                                    style={{
                                      display: 'inline-flex',
                                      borderRadius: '50%',
                                      padding:
                                        isMissed || isMenstrualMissed || memberLate ? '1px' : 0,
                                      border: memberDone
                                        ? `1.5px solid ${activeAccent.bright}`
                                        : memberLate
                                        ? '1.5px solid #f97316'
                                        : isMenstrualMissed
                                        ? '1.5px solid #ec4899'
                                        : isMissed
                                        ? '1.5px solid #ef4444'
                                        : '1.5px solid rgba(148,163,184,0.35)',
                                      background: 'transparent',
                                      cursor: isSelf ? 'default' : 'pointer',
                                      touchAction: 'manipulation',
                                    }}
                                  >
                                    <Avatar
                                      name={m.display_name}
                                      src={m.avatar_url}
                                      size={20}
                                      bg={
                                        memberDone
                                          ? activeAccent.primary
                                          : memberLate
                                          ? 'rgba(249,115,22,0.3)'
                                          : isMenstrualMissed
                                          ? 'rgba(236,72,153,0.28)'
                                          : isMissed
                                          ? 'rgba(239,68,68,0.28)'
                                          : 'rgba(51,65,85,0.75)'
                                      }
                                      color={
                                        memberDone
                                          ? activeAccent.ink
                                          : memberLate
                                          ? '#fdba74'
                                          : isMenstrualMissed
                                          ? '#f9a8d4'
                                          : isMissed
                                          ? '#fca5a5'
                                          : '#94a3b8'
                                      }
                                    />
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                          {arabic} · ends {formatTime(prayerEndTimes[key])}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '14px',
                        fontWeight: 600,
                        color: isDone ? activeAccent.softText : isLate ? '#fdba74' : '#e2e8f0',
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {formatTime(prayerTime)}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        ) : tab === 'history' ? (
          <div
            style={{
              background: cardBg,
              border: cardBorder,
              borderRadius: cardRadius,
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>History</strong>
              <div
                style={{
                  display: 'inline-flex',
                  background: 'rgba(2,6,23,0.45)',
                  padding: '3px',
                  borderRadius: '10px',
                  gap: '3px',
                }}
              >
                {(['me', 'circle'] as HistoryScope[]).map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => setHistoryScope(scope)}
                    style={{
                      ...touchBtnBase,
                      minHeight: '34px',
                      padding: '0 12px',
                      borderRadius: '8px',
                      border: 'none',
                      fontSize: '12px',
                      fontWeight: 700,
                      background: historyScope === scope ? activeAccent.primary : 'transparent',
                      color: historyScope === scope ? activeAccent.ink : '#cbd5e1',
                    }}
                  >
                    {scope === 'me' ? 'Me' : 'Circle'}
                  </button>
                ))}
              </div>
            </div>

            {historyScope === 'me' ? (
              history.length === 0 ? (
                <p style={{ margin: '8px 0', fontSize: '13px', color: '#94a3b8' }}>
                  No saved days yet. Check off prayers on the Today tab and they will appear here.
                </p>
              ) : (
                <>
                  {(() => {
                  const currentMonthKey = todayKey.slice(0, 7);
                  const groups = new Map<string, DayHistory[]>();
                  for (const day of history) {
                    const mk = day.date.slice(0, 7);
                    if (!groups.has(mk)) groups.set(mk, []);
                    groups.get(mk)!.push(day);
                  }
                  const monthEntries = Array.from(groups.entries());
                  const totalPrayersLogged = history.reduce((acc, d) => acc + countCompleted(d.completed), 0);
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: '#94a3b8', padding: '0 2px' }}>
                        <span>{history.length} days · {totalPrayersLogged} completed</span>
                        {history.length > 31 && (
                          <button
                            type="button"
                            onClick={() => setShowAllHistoryRows((v) => !v)}
                            style={{ background: 'transparent', border: 0, color: activeAccent.bright, fontSize: '11px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                          >
                            {showAllHistoryRows ? 'Compact view' : 'Show all'}
                          </button>
                        )}
                      </div>
                      {monthEntries.map(([monthKey, days]) => {
                        const isCurrentMonth = monthKey === currentMonthKey;
                        const isOpen = expandedHistoryMonths[monthKey] ?? isCurrentMonth;
                        const monthDone = days.reduce((acc, d) => acc + countCompleted(d.completed), 0);
                        const visibleDays = showAllHistoryRows ? days : days.slice(0, 31);
                        return (
                          <div key={monthKey} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => setExpandedHistoryMonths((prev) => ({ ...prev, [monthKey]: !isOpen }))}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                width: '100%',
                                padding: '8px 10px',
                                borderRadius: '10px',
                                border: '1px solid rgba(148,163,184,0.16)',
                                background: 'rgba(15,23,42,0.65)',
                                color: '#e2e8f0',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              <span>{isOpen ? '▾' : '▸'} {monthKey}</span>
                              <span style={{ color: '#94a3b8', fontWeight: 600 }}>{days.length}d · {monthDone} prayers</span>
                            </button>
                            {isOpen && visibleDays.map((day) => {
                              const count = countCompleted(day.completed);
                              return (
                                <div
                                  key={day.date}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '10px 12px',
                                    borderRadius: '12px',
                                    background: day.date === todayKey ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                                    border: day.date === todayKey ? `1px solid ${activeAccent.tintBorder}` : '1px solid transparent',
                                  }}
                                >
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{formatDayLabel(day.date)}</div>
                                    <div style={{ fontSize: '11px', color: '#64748b' }}>{day.date}</div>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                                    <div style={{ display: 'flex', gap: '4px' }}>
                                      {PRAYERS.map(({ key }) => {
                                        const label = getPrayerLabel(key);
                                        const st = day.completed[key];
                                        return (
                                          <span
                                            key={key}
                                            title={`${label}: ${st === 'prayed' ? 'Prayed' : st === 'late' ? 'Late' : 'Missed'}`}
                                            style={{
                                              width: '12px',
                                              height: '12px',
                                              borderRadius: '50%',
                                              background: st === 'prayed' ? activeAccent.primary : st === 'late' ? '#f97316' : '#334155',
                                            }}
                                          />
                                        );
                                      })}
                                    </div>
                                    <span
                                      style={{
                                        fontSize: '13px',
                                        color: count === 5 ? activeAccent.bright : activeAccent.softText,
                                        fontWeight: 700,
                                        fontVariantNumeric: 'tabular-nums',
                                        minWidth: '28px',
                                        textAlign: 'right',
                                      }}
                                    >
                                      {count}/5
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                </>
              )
            ) : !selectedCircle ? (
              <p style={{ margin: '8px 0', fontSize: '13px', color: '#94a3b8' }}>
                Tap <strong>Circles</strong> in the top bar to sign in and join a circle first.
              </p>
            ) : circleHistory.length === 0 ? (
              <p style={{ margin: '8px 0', fontSize: '13px', color: '#94a3b8' }}>
                No circle history yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                  Showing history for <strong style={{ color: '#e2e8f0' }}>{selectedCircle.name}</strong>
                </div>
                {(() => {
  const currentMonthKey = todayKey.slice(0, 7);
  const sortedCircle = [...circleHistory].sort((a, b) => b.date.localeCompare(a.date));
  const groups = new Map<string, CircleDayHistory[]>();
  for (const day of sortedCircle) {
    const mk = day.date.slice(0, 7);
    if (!groups.has(mk)) groups.set(mk, []);
    groups.get(mk)!.push(day);
  }
  const monthEntries = Array.from(groups.entries());
  const memberCount = (m: CircleDayHistory['members'][number]) =>
    typeof m.count === 'number' ? m.count : countCompleted(m.completed);
  const totalMemberLogs = sortedCircle.reduce(
    (acc, d) => acc + d.members.reduce((mAcc, m) => mAcc + memberCount(m), 0),
    0
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: '#94a3b8', padding: '0 2px' }}>
        <span>{sortedCircle.length} days {'\u00b7'} {totalMemberLogs} member prayers</span>
        {sortedCircle.length > 31 && (
          <button
            type="button"
            onClick={() => setShowAllHistoryRows((v) => !v)}
            style={{ background: 'transparent', border: 0, color: activeAccent.bright, fontSize: '11px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
          >
            {showAllHistoryRows ? 'Compact view' : 'Show all'}
          </button>
        )}
      </div>
      {monthEntries.map(([monthKey, days]) => {
        const isCurrentMonth = monthKey === currentMonthKey;
        const isOpen = expandedHistoryMonths[monthKey] ?? isCurrentMonth;
        const monthTotal = days.reduce(
          (acc, d) => acc + d.members.reduce((mAcc, m) => mAcc + memberCount(m), 0),
          0
        );
        const visibleDays = showAllHistoryRows ? days : days.slice(0, 31);
        return (
          <div key={monthKey} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <button
              type="button"
              onClick={() => setExpandedHistoryMonths((prev) => ({ ...prev, [monthKey]: !isOpen }))}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
                padding: '8px 10px',
                borderRadius: '10px',
                border: '1px solid rgba(148,163,184,0.16)',
                background: 'rgba(15,23,42,0.65)',
                color: '#e2e8f0',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <span>{isOpen ? '\u25be' : '\u25b8'} {monthKey}</span>
              <span style={{ color: '#94a3b8', fontWeight: 600 }}>{days.length}d {'\u00b7'} {monthTotal} logs</span>
            </button>
            {isOpen && (
              <div style={{ maxHeight: '340px', overflowY: 'auto', overscrollBehavior: 'contain', display: 'flex', flexDirection: 'column', gap: '6px', paddingRight: '2px' }}>
                {visibleDays.map((day) => {
                  const isPastDay = day.date < todayKey;
                  return (
                    <div
                      key={day.date}
                      style={{
                        padding: '11px 12px',
                        borderRadius: '13px',
                        background:
                          day.date === todayKey ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                        border:
                          day.date === todayKey
                            ? `1px solid ${activeAccent.tintBorder}`
                            : '1px solid transparent',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '13px' }}>{formatDayLabel(day.date)}</strong>
                        <span style={{ fontSize: '11px', color: '#64748b' }}>{day.date}</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {day.members.map((m) => {
                          const hasLate = PRAYER_KEYS.some((k) => m.completed[k] === 'late');
                          const menstrualPastDay = isPastDay && m.count < 5 && m.menstrual_mode;
                          const missedPastDay =
                            isPastDay && m.count < 5 && !m.traveller_mode && !m.menstrual_mode;
                          return (
                            <div
                              key={m.user_id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '8px',
                                fontSize: '12px',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    borderRadius: '50%',
                                    border: menstrualPastDay
                                      ? '1.5px solid #ec4899'
                                      : missedPastDay
                                      ? '1.5px solid #ef4444'
                                      : hasLate
                                      ? '1.5px solid #f97316'
                                      : 'none',
                                  }}
                                >
                                  <Avatar
                                    name={m.display_name}
                                    src={m.avatar_url}
                                    size={22}
                                    bg={
                                      m.count === 5 && !hasLate
                                        ? activeAccent.primary
                                        : menstrualPastDay
                                        ? 'rgba(236,72,153,0.28)'
                                        : missedPastDay
                                        ? 'rgba(239,68,68,0.28)'
                                        : hasLate
                                        ? 'rgba(249,115,22,0.3)'
                                        : '#334155'
                                    }
                                    color={
                                      m.count === 5 && !hasLate
                                        ? activeAccent.ink
                                        : menstrualPastDay
                                        ? '#f9a8d4'
                                        : missedPastDay
                                        ? '#fca5a5'
                                        : hasLate
                                        ? '#fdba74'
                                        : '#e2e8f0'
                                    }
                                  />
                                </span>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {m.display_name}
                                  {m.traveller_mode ? '· Traveller' : ''}
                                  {m.menstrual_mode ? '· Cycle' : ''}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                <div style={{ display: 'flex', gap: '3px' }}>
                                  {PRAYERS.map(({ key }) => {
                                    const st = m.completed[key];
                                    return (
                                      <span
                                        key={key}
                                        style={{
                                          width: '8px',
                                          height: '8px',
                                          borderRadius: '50%',
                                          background:
                                            st === 'prayed'
                                              ? activeAccent.primary
                                              : st === 'late'
                                              ? '#f97316'
                                              : menstrualPastDay
                                              ? '#ec4899'
                                              : '#334155',
                                        }}
                                      />
                                    );
                                  })}
                                </div>
                                <span
                                  style={{
                                    color: menstrualPastDay
                                      ? '#f9a8d4'
                                      : missedPastDay
                                      ? '#fca5a5'
                                      : hasLate
                                      ? '#fdba74'
                                      : activeAccent.softText,
                                    fontVariantNumeric: 'tabular-nums',
                                  }}
                                >
                                  {m.count}/5
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
})()}
              </div>
            )}
          </div>
        ) : (
          /* More Tab */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {moreTool === 'menu' ? (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '12px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setMoreTool('qibla')}
                  style={{
                    ...touchBtnBase,
                    aspectRatio: '1 / 1',
                    padding: '16px',
                    borderRadius: radiusMode === 'sharp' ? '12px' : '22px',
                    border: cardBorder,
                    background: cardBg,
                    color: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    boxShadow: '0 10px 24px rgba(0, 0, 0, 0.28)',
                    backdropFilter: 'blur(12px)',
                    textAlign: 'center',
                  }}
                >
                  <span
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '14px',
                      background: activeAccent.tintBg,
                      border: `1px solid ${activeAccent.tintBorder}`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: activeAccent.bright,
                    }}
                  >
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9" />
                      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                    </svg>
                  </span>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 700 }}>Qibla</div>
                    <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>
                      {Math.round(qiblaBearing)}° N
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMoreTool('tasbih')}
                  style={{
                    ...touchBtnBase,
                    aspectRatio: '1 / 1',
                    padding: '16px',
                    borderRadius: radiusMode === 'sharp' ? '12px' : '22px',
                    border:
                      tasbihTarget > 0 && tasbihCount >= tasbihTarget
                        ? '1.5px solid #22c55e'
                        : cardBorder,
                    background:
                      tasbihTarget > 0 && tasbihCount >= tasbihTarget
                        ? 'rgba(34, 197, 94, 0.16)'
                        : cardBg,
                    color: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    boxShadow: '0 10px 24px rgba(0, 0, 0, 0.28)',
                    backdropFilter: 'blur(12px)',
                    textAlign: 'center',
                  }}
                >
                  <span
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '14px',
                      background:
                        tasbihTarget > 0 && tasbihCount >= tasbihTarget
                          ? 'rgba(34, 197, 94, 0.22)'
                          : activeAccent.tintBg,
                      border:
                        tasbihTarget > 0 && tasbihCount >= tasbihTarget
                          ? '1px solid rgba(34, 197, 94, 0.5)'
                          : `1px solid ${activeAccent.tintBorder}`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color:
                        tasbihTarget > 0 && tasbihCount >= tasbihTarget
                          ? '#4ade80'
                          : activeAccent.bright,
                    }}
                  >
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="5" r="2" />
                      <circle cx="17.5" cy="8.5" r="2" />
                      <circle cx="17.5" cy="14.5" r="2" />
                      <circle cx="12" cy="18" r="2" />
                      <circle cx="6.5" cy="14.5" r="2" />
                      <circle cx="6.5" cy="8.5" r="2" />
                    </svg>
                  </span>
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 700 }}>Tasbih</div>
                    <div
                      style={{
                        fontSize: '11px',
                        color:
                          tasbihTarget > 0 && tasbihCount >= tasbihTarget
                            ? '#86efac'
                            : '#94a3b8',
                        marginTop: '2px',
                      }}
                    >
                      {tasbihCount}
                      {tasbihTarget > 0 ? ` / ${tasbihTarget}` : ''}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMoreTool('goal')}
                  style={{
                    ...touchBtnBase,
                    gridColumn: '1 / -1',
                    padding: '16px',
                    borderRadius: radiusMode === 'sharp' ? '12px' : '22px',
                    border: todayGoalProgress.met ? '1.5px solid #22c55e' : cardBorder,
                    background: todayGoalProgress.met ? 'rgba(34, 197, 94, 0.14)' : cardBg,
                    color: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    boxShadow: '0 10px 24px rgba(0, 0, 0, 0.28)',
                    backdropFilter: 'blur(12px)',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '12px',
                          background: todayGoalProgress.met
                            ? 'rgba(34, 197, 94, 0.22)'
                            : activeAccent.tintBg,
                          border: todayGoalProgress.met
                            ? '1px solid rgba(34, 197, 94, 0.5)'
                            : `1px solid ${activeAccent.tintBorder}`,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: todayGoalProgress.met ? '#4ade80' : activeAccent.bright,
                          fontSize: '18px',
                          fontWeight: 700,
                        }}
                      >
                        ○
                      </span>
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 700 }}>Personal Goal</div>
                        <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                          {personalGoal.mode === 'specific'
                            ? `${personalGoal.selectedPrayers.length} selected prayers`
                            : `${personalGoal.targetCount} prayers / day`}
                          {otherMembersWithGoals.length > 0
                            ? ` · ${otherMembersWithGoals.length} in circle`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: 700,
                        color: todayGoalProgress.met ? '#4ade80' : activeAccent.bright,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {todayGoalProgress.done}/{todayGoalProgress.total}
                    </span>
                  </div>
                  <div style={{ height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${todayGoalProgress.pct}%`,
                        height: '100%',
                        background: todayGoalProgress.met ? '#22c55e' : activeAccent.bright,
                        borderRadius: '999px',
                        transition: 'width 0.25s ease',
                      }}
                    />
                  </div>
                </button>
              </div>
            ) : moreTool === 'goal' ? (
              <div
                style={{
                  padding: '18px',
                  borderRadius: cardRadius,
                  background: cardBg,
                  border: cardBorder,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setMoreTool('menu')}
                    style={{ ...touchBtnBase, background: 'transparent', border: 'none', color: activeAccent.bright, fontSize: '13px', fontWeight: 600 }}
                  >← Back
                  </button>
                  <strong>Personal Goal</strong>
                  <span style={{ width: '48px' }} />
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    background: 'rgba(2,6,23,0.45)',
                    padding: '3px',
                    borderRadius: '11px',
                    gap: '4px',
                  }}
                >
                  {(
                    [
                      { key: 'count', label: 'Prayer count' },
                      { key: 'specific', label: 'Specific prayers' },
                    ] as const
                  ).map((item) => {
                    const active = personalGoal.mode === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setPersonalGoal((prev) => ({ ...prev, mode: item.key }))}
                        style={{
                          ...touchBtnBase,
                          minHeight: '36px',
                          borderRadius: '9px',
                          border: 'none',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: active ? activeAccent.primary : 'transparent',
                          color: active ? activeAccent.ink : '#cbd5e1',
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {personalGoal.mode === 'count' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '12px', color: '#94a3b8' }}>Daily prayer target</span>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px' }}>
                      {[1, 2, 3, 4, 5].map((n) => {
                        const active = personalGoal.targetCount === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setPersonalGoal((prev) => ({ ...prev, targetCount: n }))}
                            style={{
                              ...touchBtnBase,
                              minHeight: '38px',
                              borderRadius: '10px',
                              border: active ? `1.5px solid ${activeAccent.bright}` : `1px solid ${activeTheme.border}`,
                              background: active ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                              color: active ? activeAccent.bright : '#f8fafc',
                              fontSize: '13px',
                              fontWeight: 700,
                            }}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '12px', color: '#94a3b8' }}>Select which prayers to hit today</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {PRAYERS.map(({ key }) => {
                        const selected = personalGoal.selectedPrayers.includes(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() =>
                              setPersonalGoal((prev) => {
                                const exists = prev.selectedPrayers.includes(key);
                                const next = exists
                                  ? prev.selectedPrayers.filter((k) => k !== key)
                                  : [...prev.selectedPrayers, key];
                                return { ...prev, selectedPrayers: next };
                              })
                            }
                            style={{
                              ...touchBtnBase,
                              minHeight: '36px',
                              padding: '0 12px',
                              borderRadius: '999px',
                              border: selected
                                ? `1.5px solid ${activeAccent.bright}`
                                : `1px solid ${activeTheme.border}`,
                              background: selected ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                              color: selected ? activeAccent.bright : '#cbd5e1',
                              fontSize: '12px',
                              fontWeight: 700,
                            }}
                          >
                            {selected ? '✓ ' : ''}
                            {getPrayerLabel(key)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div
                  style={{
                    padding: '12px',
                    borderRadius: '12px',
                    background: 'rgba(2,6,23,0.45)',
                    border: todayGoalProgress.met
                      ? '1px solid rgba(34, 197, 94, 0.5)'
                      : `1px solid ${activeTheme.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700 }}>Today&apos;s Progression</span>
                    <span
                      style={{
                        fontSize: '13px',
                        fontWeight: 800,
                        color: todayGoalProgress.met ? '#4ade80' : activeAccent.bright,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {todayGoalProgress.done} / {todayGoalProgress.total}
                    </span>
                  </div>
                  <div style={{ height: '9px', borderRadius: '999px', background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${todayGoalProgress.pct}%`,
                        height: '100%',
                        background: todayGoalProgress.met ? '#22c55e' : activeAccent.bright,
                        borderRadius: '999px',
                        transition: 'width 0.25s ease',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '11px', color: todayGoalProgress.met ? '#86efac' : '#94a3b8' }}>
                    {personalGoal.mode === 'specific' && personalGoal.selectedPrayers.length === 0
                      ? 'Pick at least one prayer above to track.'
                      : todayGoalProgress.met
                      ? 'Goal completed for today!'
                      : `${Math.max(0, todayGoalProgress.total - todayGoalProgress.done)} more to hit your goal.`}
                  </div>
                </div>

                {otherMembersWithGoals.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      paddingTop: '6px',
                      borderTop: `1px solid ${activeTheme.border}`,
                    }}
                  >
                    <span style={{ fontSize: '11px', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Circle Members&apos; Goals
                    </span>
                    {otherMembersWithGoals.map((m) => {
                      const mGoal = m.goal ?? DEFAULT_GOAL;
                      const mProg = getGoalProgressFor(m.completed, mGoal);
                      const goalDesc =
                        mGoal.mode === 'specific'
                          ? mGoal.selectedPrayers.length > 0
                            ? mGoal.selectedPrayers.map((k) => getPrayerLabel(k)).join(', ')
                            : 'No prayers selected'
                          : `${mGoal.targetCount} prayers / day`;
                      return (
                        <div
                          key={m.user_id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '12px',
                            background: 'rgba(2,6,23,0.42)',
                            border: mProg.met
                              ? '1px solid rgba(34, 197, 94, 0.45)'
                              : `1px solid ${activeTheme.border}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '7px',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                              <Avatar
                                name={m.display_name}
                                src={m.avatar_url}
                                size={24}
                                bg={mProg.met ? '#22c55e' : activeAccent.primary}
                                color={activeAccent.ink}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {m.display_name}
                                </div>
                                <div style={{ fontSize: '10px', color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {goalDesc}
                                </div>
                              </div>
                            </div>
                            <span
                              style={{
                                fontSize: '12px',
                                fontWeight: 700,
                                color: mProg.met ? '#4ade80' : activeAccent.bright,
                                fontVariantNumeric: 'tabular-nums',
                                flexShrink: 0,
                              }}
                            >
                              {mProg.done}/{mProg.total}
                            </span>
                          </div>
                          <div style={{ height: '6px', borderRadius: '999px', background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${mProg.pct}%`,
                                height: '100%',
                                background: mProg.met ? '#22c55e' : activeAccent.primary,
                                borderRadius: '999px',
                                transition: 'width 0.25s ease',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {history.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>Your recent days</span>
                    {history.slice(0, 7).map((day) => {
                      const prog = getGoalProgressFor(day.completed, personalGoal);
                      return (
                        <div
                          key={day.date}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            fontSize: '12px',
                          }}
                        >
                          <span style={{ width: '66px', color: '#cbd5e1', flexShrink: 0 }}>
                            {formatDayLabel(day.date)}
                          </span>
                          <div style={{ flex: 1, height: '6px', borderRadius: '999px', background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${prog.pct}%`,
                                height: '100%',
                                background: prog.met ? '#22c55e' : activeAccent.primary,
                                borderRadius: '999px',
                              }}
                            />
                          </div>
                          <span
                            style={{
                              width: '38px',
                              textAlign: 'right',
                              fontVariantNumeric: 'tabular-nums',
                              color: prog.met ? '#4ade80' : '#94a3b8',
                              fontWeight: prog.met ? 700 : 500,
                            }}
                          >
                            {prog.done}/{prog.total}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : moreTool === 'qibla' ? (
              <div
                style={{
                  padding: '20px 18px',
                  borderRadius: cardRadius,
                  background: cardBg,
                  border: cardBorder,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '16px',
                }}
              >
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setMoreTool('menu')}
                    style={{ ...touchBtnBase, background: 'transparent', border: 'none', color: activeAccent.bright, fontSize: '13px', fontWeight: 600 }}
                  >← Back
                  </button>
                  <strong>Qibla Compass</strong>
                  <span style={{ width: '48px' }} />
                </div>

                <div
                  style={{
                    width: '248px',
                    height: '248px',
                    borderRadius: '50%',
                    boxSizing: 'border-box',
                    background: isAlignedWithQibla
                      ? 'radial-gradient(circle, rgba(34,197,94,0.22) 0%, rgba(2,6,23,0.9) 72%)'
                      : `radial-gradient(circle, ${activeAccent.tintBg} 0%, rgba(2,6,23,0.92) 72%)`,
                    border: isAlignedWithQibla
                      ? '2px solid #22c55e'
                      : `2px solid ${activeAccent.tintBorder}`,
                    boxShadow: isAlignedWithQibla
                      ? '0 0 36px rgba(34,197,94,0.38), inset 0 0 24px rgba(34,197,94,0.16)'
                      : `0 18px 40px rgba(0,0,0,0.45), inset 0 0 22px rgba(255,255,255,0.04)`,
                    position: 'relative',
                    overflow: 'hidden',
                    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      transformOrigin: '50% 50%',
                      transform: `rotate(${deviceHeading === null ? 0 : -deviceHeading}deg)`,
                      transition: 'transform 0.09s linear',
                      pointerEvents: 'none',
                    }}
                  >
                    <svg
                      viewBox="0 0 244 244"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        display: 'block',
                      }}
                    >
                      <circle cx="122" cy="122" r="114" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />
                      <circle cx="122" cy="122" r="92" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" strokeDasharray="3 5" />
                      {Array.from({ length: 72 }).map((_, i) => {
                        const angle = i * 5;
                        const isMajor = angle % 90 === 0;
                        const isMedium = angle % 30 === 0 && !isMajor;
                        const rad = ((angle - 90) * Math.PI) / 180;
                        const rOuter = 110;
                        const rInner = isMajor ? 97 : isMedium ? 101 : 105;
                        return (
                          <line
                            key={i}
                            x1={122 + rInner * Math.cos(rad)}
                            y1={122 + rInner * Math.sin(rad)}
                            x2={122 + rOuter * Math.cos(rad)}
                            y2={122 + rOuter * Math.sin(rad)}
                            stroke={
                              isMajor
                                ? angle === 0
                                  ? '#ef4444'
                                  : '#e2e8f0'
                                : isMedium
                                ? 'rgba(226,232,240,0.45)'
                                : 'rgba(148,163,184,0.22)'
                            }
                            strokeWidth={isMajor ? 2.2 : isMedium ? 1.4 : 0.9}
                            strokeLinecap="round"
                          />
                        );
                      })}
                      <text x="122" y="34" textAnchor="middle" dominantBaseline="central" fill="#f87171" fontSize="13" fontWeight="800">N</text>
                      <text x="210" y="122" textAnchor="middle" dominantBaseline="central" fill="#94a3b8" fontSize="11" fontWeight="700">E</text>
                      <text x="122" y="210" textAnchor="middle" dominantBaseline="central" fill="#94a3b8" fontSize="11" fontWeight="700">S</text>
                      <text x="34" y="122" textAnchor="middle" dominantBaseline="central" fill="#94a3b8" fontSize="11" fontWeight="700">W</text>

                      <g
                        transform={`rotate(${qiblaBearing} 122 122)`}
                        style={{
                          filter: isAlignedWithQibla
                            ? 'drop-shadow(0 0 10px rgba(74,222,128,0.8))'
                            : `drop-shadow(0 0 10px ${activeAccent.primary})`,
                        }}
                      >
                        <polygon
                          points="122,46 130,122 122,111 114,122"
                          fill={isAlignedWithQibla ? '#4ade80' : activeAccent.bright}
                        />
                        <polygon
                          points="122,198 128,122 122,131 116,122"
                          fill="rgba(148,163,184,0.35)"
                        />
                        <rect
                          x="115"
                          y="32"
                          width="14"
                          height="14"
                          rx="3"
                          fill="#0f172a"
                          stroke={isAlignedWithQibla ? '#4ade80' : '#fbbf24'}
                          strokeWidth="1.8"
                        />
                        <line
                          x1="116"
                          y1="37"
                          x2="128"
                          y2="37"
                          stroke={isAlignedWithQibla ? '#4ade80' : '#fbbf24'}
                          strokeWidth="1.6"
                        />
                      </g>
                    </svg>
                  </div>

                  <div
                    style={{
                      position: 'absolute',
                      top: '2px',
                      left: '50%',
                      marginLeft: '-5px',
                      width: 0,
                      height: 0,
                      borderLeft: '5px solid transparent',
                      borderRight: '5px solid transparent',
                      borderTop: `8px solid ${isAlignedWithQibla ? '#4ade80' : '#e2e8f0'}`,
                      pointerEvents: 'none',
                    }}
                  />

                  <div
                    style={{
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      width: '18px',
                      height: '18px',
                      marginLeft: '-9px',
                      marginTop: '-9px',
                      borderRadius: '50%',
                      background: isAlignedWithQibla ? '#22c55e' : activeAccent.primary,
                      border: '3px solid #090d16',
                      boxShadow: '0 0 10px rgba(0,0,0,0.6)',
                      pointerEvents: 'none',
                    }}
                  />
                </div>

                <div style={{ textAlign: 'center', fontSize: '13px', color: '#e2e8f0' }}>
                  {isAlignedWithQibla ? (
                    <div style={{ fontSize: '14px', fontWeight: 700, color: '#4ade80', marginBottom: '2px' }}>
                      Aligned with Qibla
                    </div>
                  ) : null}
                  Qibla bearing: <strong>{Math.round(qiblaBearing)}°</strong> from true North
                  <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>
                    {deviceHeading === null
                      ? 'Static bearing shown. Enable live compass on mobile.'
                      : `Live heading: ${Math.round(deviceHeading)}°`}
                  </div>
                </div>

                {!compassActive && (
                  <button
                    type="button"
                    onClick={enableCompass}
                    style={{
                      ...touchBtnBase,
                      padding: '0 18px',
                      borderRadius: '12px',
                      border: 'none',
                      background: activeAccent.primary,
                      color: activeAccent.ink,
                      fontWeight: 700,
                      fontSize: '13px',
                    }}
                  >
                    Enable Live Compass
                  </button>
                )}
                {compassError && <p style={{ margin: 0, fontSize: '12px', color: '#f87171' }}>{compassError}</p>}
              </div>
            ) : (() => {
              const targetReached = tasbihTarget > 0 && tasbihCount >= tasbihTarget;
              return (
                <div
                  style={{
                    padding: '18px',
                    borderRadius: cardRadius,
                    background: cardBg,
                    border: cardBorder,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setMoreTool('menu')}
                      style={{ ...touchBtnBase, background: 'transparent', border: 'none', color: activeAccent.bright, fontSize: '13px', fontWeight: 600 }}
                    >← Back
                    </button>
                    <strong>Tasbih Counter</strong>
                    <button
                      type="button"
                      onClick={() => setTasbihCount(0)}
                      style={{ ...touchBtnBase, background: 'transparent', border: 'none', color: '#f87171', fontSize: '12px', fontWeight: 600 }}
                    >
                      Reset
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', overflowX: 'auto' }}>
                    {['SubhanAllah', 'Alhamdulillah', 'Allahu Akbar'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTasbihLabel(preset)}
                        style={{
                          ...touchBtnBase,
                          minHeight: '34px',
                          padding: '0 12px',
                          borderRadius: '999px',
                          border:
                            tasbihLabel === preset
                              ? `1px solid ${activeAccent.bright}`
                              : `1px solid ${activeTheme.border}`,
                          background: tasbihLabel === preset ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                          color: '#f8fafc',
                          fontSize: '12px',
                          flexShrink: 0,
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.vibrate?.(targetReached ? 30 : 15);
                      setTasbihCount((c) => c + 1);
                    }}
                    style={{
                      ...touchBtnBase,
                      height: '185px',
                      borderRadius: cardRadius,
                      border: targetReached
                        ? '2px solid #22c55e'
                        : `2px solid ${activeAccent.tintBorder}`,
                      background: targetReached
                        ? 'rgba(34, 197, 94, 0.2)'
                        : activeAccent.tintBg,
                      boxShadow: targetReached
                        ? '0 0 24px rgba(34, 197, 94, 0.28)'
                        : 'none',
                      color: '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      transition: 'background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '14px',
                        color: targetReached ? '#86efac' : activeAccent.softText,
                        fontWeight: 600,
                      }}
                    >
                      {tasbihLabel}
                    </span>
                    <span
                      style={{
                        fontSize: '50px',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        color: targetReached ? '#4ade80' : '#f8fafc',
                      }}
                    >
                      {tasbihCount}
                    </span>
                    <span
                      style={{
                        fontSize: '12px',
                        color: targetReached ? '#86efac' : '#94a3b8',
                        fontWeight: targetReached ? 700 : 500,
                      }}
                    >
                      {targetReached
                        ? `Target reached! (${tasbihTarget})`
                        : `Tap to count${tasbihTarget > 0 ? `· Target ${tasbihTarget}` : ''}`}
                    </span>
                  </button>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                    {[33, 99, 0].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTasbihTarget(t)}
                        style={{
                          ...touchBtnBase,
                          minHeight: '36px',
                          borderRadius: '10px',
                          border:
                            tasbihTarget === t
                              ? `1px solid ${activeAccent.bright}`
                              : `1px solid ${activeTheme.border}`,
                          background: tasbihTarget === t ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                          color: '#f8fafc',
                          fontSize: '12px',
                          fontWeight: 600,
                        }}
                      >
                        {t === 0 ? 'No limit' : `Target ${t}`}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Confirm Uncheck Past Prayer Modal */}
      {confirmUncheckKey && (
        <div
          onClick={() => setConfirmUncheckKey(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '320px',
              background: activeTheme.surface,
              border: `1px solid ${activeTheme.border}`,
              borderRadius: '18px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <strong style={{ fontSize: '15px' }}>Uncheck {getPrayerLabel(confirmUncheckKey)}?</strong>
            <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8' }}>
              This prayer&apos;s window has already ended. Are you sure you want to remove it?
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setConfirmUncheckKey(null)}
                style={{
                  ...touchBtnBase,
                  flex: 1,
                  borderRadius: '11px',
                  border: `1px solid ${activeTheme.border}`,
                  background: activeTheme.card,
                  color: '#e2e8f0',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const k = confirmUncheckKey;
                  setConfirmUncheckKey(null);
                  await applyPrayerStatus(k, 'none');
                }}
                style={{
                  ...touchBtnBase,
                  flex: 1,
                  borderRadius: '11px',
                  border: 'none',
                  background: '#ef4444',
                  color: '#fff',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                Uncheck
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Late Check Modal */}
      {confirmLateCheckKey && (
        <div
          onClick={() => setConfirmLateCheckKey(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '320px',
              background: activeTheme.surface,
              border: `1px solid ${activeTheme.border}`,
              borderRadius: '18px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <strong style={{ fontSize: '15px' }}>
              Did you pray {getPrayerLabel(confirmLateCheckKey)} on time?
            </strong>
            <p style={{ margin: 0, fontSize: '13px', color: '#94a3b8' }}>
              Selecting <strong>No</strong> will mark it in orange as prayed late.
            </p>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={async () => {
                  const k = confirmLateCheckKey;
                  setConfirmLateCheckKey(null);
                  await applyPrayerStatus(k, 'late');
                }}
                style={{
                  ...touchBtnBase,
                  flex: 1,
                  borderRadius: '11px',
                  border: 'none',
                  background: '#f97316',
                  color: '#fff',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                No (Late)
              </button>
              <button
                type="button"
                onClick={async () => {
                  const k = confirmLateCheckKey;
                  setConfirmLateCheckKey(null);
                  await applyPrayerStatus(k, 'prayed');
                }}
                style={{
                  ...touchBtnBase,
                  flex: 1,
                  borderRadius: '11px',
                  border: 'none',
                  background: activeAccent.primary,
                  color: activeAccent.ink,
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                Yes (On time)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tap-to-Remind Nudge Modal */}
      {nudgeTarget && (
        <div
          onClick={() => setNudgeTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 60,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '320px',
              background: activeTheme.surface,
              border: `1px solid ${activeAccent.tintBorder}`,
              borderRadius: '18px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Avatar
                name={nudgeTarget.member.display_name}
                src={nudgeTarget.member.avatar_url}
                size={38}
                bg={activeAccent.primary}
                color={activeAccent.ink}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '14px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {nudgeTarget.member.display_name}
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                  Send a reminder for {nudgeTarget.prayerLabel}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setNudgeTarget(null)}
                style={{
                  ...touchBtnBase,
                  flex: 1,
                  borderRadius: '11px',
                  border: `1px solid ${activeTheme.border}`,
                  background: activeTheme.card,
                  color: '#e2e8f0',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingNudge}
                onClick={sendNudge}
                style={{
                  ...touchBtnBase,
                  flex: 1,
                  borderRadius: '11px',
                  border: 'none',
                  background: activeAccent.primary,
                  color: activeAccent.ink,
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                {sendingNudge ? 'Sending...' : 'Send reminder'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Native-Style 3-Tab Bottom Dock */}
      <nav
        aria-label="Primary navigation"
        style={{
          position: 'fixed',
          bottom: 'calc(10px + env(safe-area-inset-bottom))',
          left: 'calc(14px + env(safe-area-inset-left))',
          right: 'calc(14px + env(safe-area-inset-right))',
          zIndex: 30,
          display: 'flex',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
          {tab === 'today' && showYesterdayOption && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                pointerEvents: 'auto',
                position: 'absolute',
                bottom: 'calc(100% + 10px)',
                left: '50%',
                transform: 'translateX(-50%)',
                padding: '6px 12px',
                borderRadius: '12px',
                background: '#0f172a',
                border: '1px solid rgba(255,255,255,0.22)',
                boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
                zIndex: 60,
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const nextOffset = isViewingYesterday ? 0 : -1;
                  setDateOffset(nextOffset);
                  setShowYesterdayOption(false);
                  showToast(nextOffset === -1 ? `Viewing Yesterday (${yesterdayKey})` : `Back to Today (${todayKey})`);
                }}
                style={{ background: 'transparent', border: 0, color: '#e2e8f0', fontSize: '12px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {isViewingYesterday ? 'Back to Today' : `Yesterday · ${yesterdayKey.slice(5)}`}
              </button>
            </div>
          )}
        <div
          style={{
            pointerEvents: 'auto',
            position: 'relative',
            width: '100%',
            maxWidth: '360px',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            padding: '4px',
            borderRadius: '999px',
            background: activeTheme.surface,
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            border: `1px solid ${activeTheme.border}`,
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.42)',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '4px',
              bottom: '4px',
              left: '4px',
              width: 'calc(33.333% - 2.66px)',
              borderRadius: '999px',
              background: activeAccent.tintBg,
              border: `1px solid ${activeAccent.tintBorder}`,
              transform:
                tab === 'today'
                  ? 'translateX(0%)'
                  : tab === 'history'
                  ? 'translateX(100%)'
                  : 'translateX(200%)',
              transition: 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />

          {(
            [
              { key: 'today', label: 'Today' },
              { key: 'history', label: 'History' },
              { key: 'more', label: 'More' },
            ] as const
          ).map(({ key, label }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (key === 'today' && tab === 'today') {
                    setShowYesterdayOption((prev) => !prev);
                    return;
                  }
                  setShowYesterdayOption(false);
                  setTab(key);
                  if (key === 'more') setMoreTool('menu');
                }}
                style={{
                  ...touchBtnBase,
                  position: 'relative',
                  zIndex: 1,
                  minHeight: '46px',
                  borderRadius: '999px',
                  border: 'none',
                  background: 'transparent',
                  color: active ? activeAccent.bright : '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  fontWeight: active ? 700 : 600,
                  fontSize: '13px',
                  letterSpacing: '-0.01em',
                  transition: 'color 0.18s ease',
                }}
              >
                <span>{key === 'today' ? (<>{isViewingYesterday ? 'Yesterday' : 'Today'} <span aria-hidden="true">▴</span></>) : label}</span>
              </button>
            );
          })}
        </div>
      </nav>{/* Settings Bottom Sheet with Sub-Folders */}
      {showSettingsSheet && (
        <div
          onClick={() => setShowSettingsSheet(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '440px',
              maxHeight: '86dvh',
              overflowY: 'auto',
              background: activeTheme.surface,
              borderTopLeftRadius: '22px',
              borderTopRightRadius: '22px',
              border: `1px solid ${activeAccent.tintBorder}`,
              padding: '16px 16px calc(24px + env(safe-area-inset-bottom))',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              {settingsFolder === 'menu' ? (
                <strong style={{ fontSize: '16px' }}>Settings</strong>
              ) : (
                <button
                  type="button"
                  onClick={() => setSettingsFolder('menu')}
                  style={{
                    ...touchBtnBase,
                    minHeight: '34px',
                    padding: '0 8px',
                    borderRadius: '9px',
                    border: 'none',
                    background: 'transparent',
                    color: activeAccent.bright,
                    fontSize: '13px',
                    fontWeight: 700,
                  }}
                >Settings
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSettingsSheet(false)}
                style={{
                  ...touchBtnBase,
                  minHeight: '34px',
                  padding: '0 12px',
                  borderRadius: '9px',
                  border: 'none',
                  background: activeTheme.card,
                  color: '#e2e8f0',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Done
              </button>
            </div>

            {settingsFolder === 'menu' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(
                  [
                    {
                      key: 'account',
                      title: 'Account',
                      subtitle: displayName || session?.user?.email || 'Avatar & username',
                    },
                    {
                      key: 'appearance',
                      title: 'Appearance',
                      subtitle: `${THEMES[theme].label} · ${ACCENTS[accent].label} · ${prayerNameLang.toUpperCase()}`,
                    },
                    {
                      key: 'prayer',
                      title: 'Prayer & Modes',
                      subtitle: `${travellerMode ? 'Traveller ON' : 'Traveller OFF'} · ${menstrualMode ? 'Cycle ON' : 'Cycle OFF'}`,
                    },
                    {
                      key: 'notifications',
                      title: 'Notifications',
                      subtitle: notificationsEnabled ? 'Enabled' : 'Off',
                    },
                    {
                      key: 'location',
                      title: 'Location',
                      subtitle: locationConfig.label,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSettingsFolder(item.key)}
                    style={{
                      ...touchBtnBase,
                      padding: '13px 14px',
                      borderRadius: '13px',
                      border: `1px solid ${activeTheme.border}`,
                      background: activeTheme.card,
                      color: '#f8fafc',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      textAlign: 'left',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 600 }}>{item.title}</div>
                      <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>{item.subtitle}</div>
                    </div>
                    <span style={{ color: '#94a3b8', fontSize: '16px' }}>→</span>
                  </button>
                ))}
                              <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={checkForLatestUpdate}
                  style={{
                    ...touchBtnBase,
                    marginTop: '4px',
                    padding: '13px 14px',
                    borderRadius: '13px',
                    border: `1px solid ${activeAccent.tintBorder}`,
                    background: activeAccent.tintBg,
                    color: activeAccent.bright,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '14px',
                    fontWeight: 700,
                  }}
                >
                  <span>{checkingUpdate ? 'Checking for newest update...' : 'Check for newest update'}</span>
                  <span style={{ fontSize: '12px', color: activeAccent.softText }}>
                    {apkUpdate ? apkUpdate.versionName : '\u21bb'}
                  </span>
                </button>
                {apkUpdate && (
                  <button
                    type="button"
                    onClick={() => openExternalUrl(apkUpdate.apkUrl)}
                    style={{
                      ...touchBtnBase,
                      padding: '11px 14px',
                      borderRadius: '12px',
                      border: 'none',
                      background: activeAccent.primary,
                      color: activeAccent.ink,
                      fontSize: '13px',
                      fontWeight: 700,
                    }}
                  >
                    Download APK ({apkUpdate.versionName})
                  </button>
                )}
                {updateCheckStatus && (
                  <p style={{ margin: '2px 2px 0', fontSize: '12px', color: '#94a3b8' }}>
                    {updateCheckStatus}
                  </p>
                )}
</div>
            )}

            {settingsFolder === 'account' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '12px',
                    borderRadius: '12px',
                    background: activeTheme.card,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <Avatar
                      name={displayName || session?.user?.email || 'Me'}
                      src={avatarUrl}
                      size={40}
                      bg={activeAccent.primary}
                      color={activeAccent.ink}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '13px', fontWeight: 600 }}>Profile picture</div>
                      <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                        {uploadingAvatar ? 'Compressing & uploading...' : 'Shown in circles & prayer rows'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                    <label
                      style={{
                        ...touchBtnBase,
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '0 11px',
                        borderRadius: '9px',
                        background: activeAccent.tintBg,
                        color: activeAccent.bright,
                        border: `1px solid ${activeAccent.tintBorder}`,
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      Change
                      <input
                        id="avatar-upload"
                        name="avatarUpload"
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarChange}
                        disabled={uploadingAvatar}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={removeAvatar}
                        style={{
                          ...touchBtnBase,
                          padding: '0 9px',
                          borderRadius: '9px',
                          background: 'rgba(248,113,113,0.14)',
                          color: '#f87171',
                          border: '1px solid rgba(248,113,113,0.35)',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={saveUsername}
                  style={{
                    display: 'flex',
                    gap: '8px',
                    padding: '12px',
                    borderRadius: '12px',
                    background: activeTheme.card,
                  }}
                >
                  <input
                    id="profile-display-name"
                    name="profileDisplayName"
                    autoComplete="username"
                    style={inputStyle}
                    placeholder="Username / display name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={40}
                  />
                  <button
                    type="submit"
                    disabled={savingUsername}
                    style={{
                      ...touchBtnBase,
                      background: activeAccent.primary,
                      color: activeAccent.ink,
                      border: 'none',
                      borderRadius: '11px',
                      padding: '0 14px',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {savingUsername ? 'Saving...' : 'Save'}
                  </button>
                </form>
              </div>
            )}

            {settingsFolder === 'appearance' && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  padding: '12px',
                  borderRadius: '12px',
                  background: activeTheme.card,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>Themes</span>
                  <div
                    style={{
                      display: 'flex',
                      gap: '10px',
                      overflowX: 'auto',
                      paddingBottom: '6px',
                      WebkitOverflowScrolling: 'touch',
                    }}
                  >
                    {(Object.keys(THEMES) as ThemeMode[]).map((mode) => {
                      const t = THEMES[mode];
                      const selected = theme === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setTheme(mode)}
                          style={{
                            ...touchBtnBase,
                            flexShrink: 0,
                            width: '112px',
                            padding: '8px',
                            borderRadius: '14px',
                            border: selected
                              ? `2px solid ${activeAccent.bright}`
                              : `1px solid ${activeTheme.border}`,
                            background: t.bg,
                            color: '#f8fafc',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '7px',
                            textAlign: 'left',
                            boxShadow: selected ? `0 0 0 1px ${activeAccent.tintBorder}` : 'none',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              height: '44px',
                              borderRadius: '9px',
                              background: `linear-gradient(135deg, ${activeAccent.heroStart} 0%, ${t.heroEnd} 100%)`,
                              border: `1px solid ${t.border}`,
                              padding: '6px',
                              boxSizing: 'border-box',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                            }}
                          >
                            <div
                              style={{
                                width: '62%',
                                height: '5px',
                                borderRadius: '999px',
                                background: activeAccent.bright,
                              }}
                            />
                            <div
                              style={{
                                width: '100%',
                                height: '6px',
                                borderRadius: '4px',
                                background: t.card,
                              }}
                            />
                          </div>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: selected ? 700 : 600,
                              color: selected ? activeAccent.bright : '#e2e8f0',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {t.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  <span style={{ fontSize: '11px', color: '#94a3b8' }}>Accent colors</span>
                  <div
                    style={{
                      display: 'flex',
                      gap: '10px',
                      overflowX: 'auto',
                      paddingBottom: '6px',
                      WebkitOverflowScrolling: 'touch',
                    }}
                  >
                    {(Object.keys(ACCENTS) as AccentKey[]).map((key) => {
                      const item = ACCENTS[key];
                      const selected = accent === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setAccent(key)}
                          style={{
                            ...touchBtnBase,
                            flexShrink: 0,
                            width: '92px',
                            padding: '8px',
                            borderRadius: '14px',
                            border: selected ? `2px solid ${item.bright}` : `1px solid ${activeTheme.border}`,
                            background: 'rgba(2,6,23,0.55)',
                            color: '#f8fafc',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '7px',
                            alignItems: 'flex-start',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              height: '36px',
                              borderRadius: '9px',
                              background: `linear-gradient(135deg, ${item.heroStart} 0%, ${item.primary} 100%)`,
                              border: `1px solid ${item.tintBorder}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0 8px',
                              boxSizing: 'border-box',
                            }}
                          >
                            <span
                              style={{
                                width: '12px',
                                height: '12px',
                                borderRadius: '50%',
                                background: item.bright,
                              }}
                            />
                            <span
                              style={{
                                width: '24px',
                                height: '6px',
                                borderRadius: '999px',
                                background: item.softText,
                              }}
                            />
                          </div>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: selected ? 700 : 600,
                              color: selected ? item.bright : '#e2e8f0',
                            }}
                          >
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>Row density</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                      {(['comfortable', 'compact'] as DensityMode[]).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDensity(d)}
                          style={{
                            ...touchBtnBase,
                            minHeight: '34px',
                            borderRadius: '8px',
                            border: density === d ? `1px solid ${activeAccent.bright}` : 'none',
                            background: density === d ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                            color: '#f8fafc',
                            fontSize: '11px',
                            fontWeight: 600,
                          }}
                        >
                          {d === 'comfortable' ? 'Roomy' : 'Compact'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>Clock</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                      {(['24h', '12h'] as ClockFormat[]).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setClockFormat(fmt)}
                          style={{
                            ...touchBtnBase,
                            minHeight: '34px',
                            borderRadius: '8px',
                            border: clockFormat === fmt ? `1px solid ${activeAccent.bright}` : 'none',
                            background: clockFormat === fmt ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                            color: '#f8fafc',
                            fontSize: '11px',
                            fontWeight: 600,
                          }}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>Prayer names</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
                      <button
                        type="button"
                        onClick={() => setPrayerNameLang('en')}
                        style={{
                          ...touchBtnBase,
                          minHeight: '34px',
                          borderRadius: '8px',
                          border: prayerNameLang === 'en' ? `1px solid ${activeAccent.bright}` : 'none',
                          background: prayerNameLang === 'en' ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                          color: '#f8fafc',
                          fontSize: '11px',
                          fontWeight: 600,
                        }}
                      >
                        English
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrayerNameLang('tr')}
                        style={{
                          ...touchBtnBase,
                          minHeight: '34px',
                          borderRadius: '8px',
                          border:
                            prayerNameLang === 'tr'
                              ? '1.5px solid #fca5a5'
                              : '1px solid rgba(227,10,23,0.55)',
                          background:
                            prayerNameLang === 'tr'
                              ? 'linear-gradient(135deg, #b91c1c 0%, #e30a17 100%)'
                              : 'rgba(227,10,23,0.22)',
                          color: '#ffffff',
                          fontSize: '11px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '5px',
                          boxShadow:
                            prayerNameLang === 'tr'
                              ? '0 0 14px rgba(227,10,23,0.45)'
                              : 'none',
                        }}
                      >
                        <TurkishFlagIcon size={15} />
                        <span>Türkçe</span>
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>Corners</span>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' }}>
                      {(
                        [
                          { key: 'sharp', label: 'Sharp' },
                          { key: 'rounded', label: 'Round' },
                          { key: 'soft', label: 'Soft' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setRadiusMode(item.key)}
                          style={{
                            ...touchBtnBase,
                            minHeight: '34px',
                            borderRadius: '8px',
                            border: radiusMode === item.key ? `1px solid ${activeAccent.bright}` : 'none',
                            background: radiusMode === item.key ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                            color: '#f8fafc',
                            fontSize: '11px',
                            fontWeight: 600,
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {settingsFolder === 'prayer' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '12px',
                    borderRadius: '12px',
                    background: activeTheme.card,
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>Traveller Mode</div>
                    <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                      Check off upcoming prayers &amp; skip red missed marks for today
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTravellerMode((prev) => !prev)}
                    style={{
                      ...touchBtnBase,
                      background: travellerMode ? activeAccent.primary : '#1e293b',
                      color: travellerMode ? activeAccent.ink : '#cbd5e1',
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0 14px',
                      fontSize: '12px',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {travellerMode ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '12px',
                    borderRadius: '12px',
                    background: activeTheme.card,
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>Menstrual Cycle</div>
                    <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                      Mark unchecked prayers in pink only after their window ends
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMenstrualMode((prev) => !prev)}
                    style={{
                      ...touchBtnBase,
                      background: menstrualMode ? '#ec4899' : '#1e293b',
                      color: menstrualMode ? '#fdf2f8' : '#cbd5e1',
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0 14px',
                      fontSize: '12px',
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {menstrualMode ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
            )}

            {settingsFolder === 'notifications' && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  padding: '12px',
                  borderRadius: '12px',
                  background: activeTheme.card,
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
                      ...touchBtnBase,
                      background: notificationsEnabled ? activeAccent.primary : '#1e293b',
                      color: notificationsEnabled ? activeAccent.ink : '#cbd5e1',
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0 14px',
                      fontSize: '12px',
                      fontWeight: 700,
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
                      borderTop: `1px solid ${activeTheme.border}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '12px', color: '#e2e8f0' }}>When prayer starts</span>
                      <button
                        type="button"
                        onClick={() => setNotifyAtStart((prev) => !prev)}
                        style={{
                          ...touchBtnBase,
                          minHeight: '32px',
                          background: notifyAtStart ? activeAccent.primary : '#1e293b',
                          color: notifyAtStart ? activeAccent.ink : '#cbd5e1',
                          border: 'none',
                          borderRadius: '999px',
                          padding: '0 11px',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                      >
                        {notifyAtStart ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '12px', color: '#e2e8f0' }}>Remind me before prayer ends</span>
                        <button
                          type="button"
                          onClick={() => setNotifySelfBeforeEnd((prev) => !prev)}
                          style={{
                            ...touchBtnBase,
                            minHeight: '32px',
                            background: notifySelfBeforeEnd ? activeAccent.primary : '#1e293b',
                            color: notifySelfBeforeEnd ? activeAccent.ink : '#cbd5e1',
                            border: 'none',
                            borderRadius: '999px',
                            padding: '0 11px',
                            fontSize: '11px',
                            fontWeight: 700,
                          }}
                        >
                          {notifySelfBeforeEnd ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      {notifySelfBeforeEnd && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#94a3b8' }}>
                          <span>Notify</span>
                          <input
                            id="notify-self-mins"
                            name="notifySelfMins"
                            type="number"
                            inputMode="numeric"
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

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '12px', color: '#e2e8f0' }}>Remind if circle hasn&apos;t prayed</span>
                        <button
                          type="button"
                          onClick={() => setNotifyCircleBeforeEnd((prev) => !prev)}
                          style={{
                            ...touchBtnBase,
                            minHeight: '32px',
                            background: notifyCircleBeforeEnd ? activeAccent.primary : '#1e293b',
                            color: notifyCircleBeforeEnd ? activeAccent.ink : '#cbd5e1',
                            border: 'none',
                            borderRadius: '999px',
                            padding: '0 11px',
                            fontSize: '11px',
                            fontWeight: 700,
                          }}
                        >
                          {notifyCircleBeforeEnd ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      {notifyCircleBeforeEnd && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11px', color: '#94a3b8' }}>
                          <span>Notify</span>
                          <input
                            id="notify-circle-mins"
                            name="notifyCircleMins"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={240}
                            value={circleBeforeEndMins}
                            onChange={(e) => setCircleBeforeEndMins(Math.max(1, Number(e.target.value) || 1))}
                            style={miniNumberStyle}
                          />
                          <span>min before their window ends</span>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '12px', color: '#e2e8f0' }}>Notify if someone misses a prayer</span>
                      <button
                        type="button"
                        onClick={() => setNotifyCircleMissed((prev) => !prev)}
                        style={{
                          ...touchBtnBase,
                          minHeight: '32px',
                          background: notifyCircleMissed ? activeAccent.primary : '#1e293b',
                          color: notifyCircleMissed ? activeAccent.ink : '#cbd5e1',
                          border: 'none',
                          borderRadius: '999px',
                          padding: '0 11px',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                      >
                        {notifyCircleMissed ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {settingsFolder === 'location' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', color: '#94a3b8' }}>Location</span>
                  <button
                    type="button"
                    onClick={useMyLocation}
                    style={{
                      ...touchBtnBase,
                      minHeight: '34px',
                      background: activeAccent.tintBg,
                      color: activeAccent.bright,
                      border: `1px solid ${activeAccent.tintBorder}`,
                      borderRadius: '9px',
                      padding: '0 11px',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  >
                    Use GPS
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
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
                        showToast(`Location set to ${city.label}.`);
                      }}
                      style={{
                        ...touchBtnBase,
                        minHeight: '34px',
                        padding: '0 11px',
                        borderRadius: '999px',
                        flexShrink: 0,
                        border:
                          locationConfig.label === city.label
                            ? `1px solid ${activeAccent.bright}`
                            : `1px solid ${activeTheme.border}`,
                        background:
                          locationConfig.label === city.label
                            ? activeAccent.tintBg
                            : 'rgba(2,6,23,0.45)',
                        color: '#e2e8f0',
                        fontSize: '12px',
                      }}
                    >
                      {city.label}
                    </button>
                  ))}
                </div>

                <form onSubmit={saveCustomLocation} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <input
                    id="custom-city-label"
                    name="customCityLabel"
                    style={inputStyle}
                    placeholder="Custom city / label"
                    value={customCityLabel}
                    onChange={(e) => setCustomCityLabel(e.target.value)}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <input
                      id="custom-lat"
                      name="customLat"
                      style={inputStyle}
                      placeholder="Latitude"
                      value={customLat}
                      onChange={(e) => setCustomLat(e.target.value)}
                    />
                    <input
                      id="custom-lng"
                      name="customLng"
                      style={inputStyle}
                      placeholder="Longitude"
                      value={customLng}
                      onChange={(e) => setCustomLng(e.target.value)}
                    />
                  </div>
                  <button
                    type="submit"
                    style={{
                      ...touchBtnBase,
                      background: activeAccent.tintBg,
                      color: activeAccent.bright,
                      border: `1px solid ${activeAccent.tintBorder}`,
                      borderRadius: '11px',
                      padding: '10px',
                      fontSize: '13px',
                      fontWeight: 700,
                    }}
                  >
                    Save Location
                  </button>
                </form>
              </div>
            )}

            {settingsNotice && (
              <p style={{ margin: 0, fontSize: '12px', color: activeAccent.softText }}>{settingsNotice}</p>
            )}
          </div>
        </div>
      )}

      {/* Circles Bottom Sheet */}
      {showCirclesSheet && (
        <div
          onClick={() => setShowCirclesSheet(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '440px',
              maxHeight: '86dvh',
              overflowY: 'auto',
              background: activeTheme.surface,
              borderTopLeftRadius: '22px',
              borderTopRightRadius: '22px',
              border: `1px solid ${activeAccent.tintBorder}`,
              padding: '16px 16px calc(24px + env(safe-area-inset-bottom))',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '16px' }}>Circles</strong>
              <button
                type="button"
                onClick={() => setShowCirclesSheet(false)}
                style={{
                  ...touchBtnBase,
                  minHeight: '34px',
                  padding: '0 12px',
                  borderRadius: '9px',
                  border: 'none',
                  background: activeTheme.card,
                  color: '#e2e8f0',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Done
              </button>
            </div>

            {!session ? (
              <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <strong style={{ fontSize: '15px' }}>
                  {authMode === 'signin' ? 'Sign in to join Circles' : 'Create your account'}
                </strong>
                {authMode === 'signup' && (
                  <input
                    id="auth-display-name"
                    name="authDisplayName"
                    autoComplete="name"
                    style={inputStyle}
                    placeholder="Display name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                )}
                <input
                  id="auth-email"
                  name="authEmail"
                  autoComplete="email"
                  style={inputStyle}
                  type="email"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <input
                  id="auth-password"
                  name="authPassword"
                  autoComplete="current-password"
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
                    ...touchBtnBase,
                    background: activeAccent.primary,
                    color: activeAccent.ink,
                    border: 'none',
                    borderRadius: '11px',
                    padding: '11px',
                    fontWeight: 700,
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
                    ...touchBtnBase,
                    background: 'transparent',
                    color: '#94a3b8',
                    border: 'none',
                    fontSize: '13px',
                  }}
                >
                  {authMode === 'signin' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
                </button>
                {authMessage && <p style={{ margin: 0, fontSize: '13px', color: activeAccent.softText }}>{authMessage}</p>}
              </form>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: '#94a3b8' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {session.user.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => supabase.auth.signOut()}
                    style={{
                      ...touchBtnBase,
                      minHeight: '32px',
                      background: 'transparent',
                      color: '#f87171',
                      border: 'none',
                      fontSize: '12px',
                      flexShrink: 0,
                    }}
                  >
                    Sign out
                  </button>
                </div>

                <form onSubmit={createCircle} style={{ display: 'flex', gap: '8px' }}>
                  <input
                    id="new-circle-name"
                    name="newCircleName"
                    style={inputStyle}
                    placeholder="New circle name"
                    value={newCircleName}
                    onChange={(e) => setNewCircleName(e.target.value)}
                  />
                  <button
                    type="submit"
                    style={{
                      ...touchBtnBase,
                      background: activeAccent.primary,
                      color: activeAccent.ink,
                      border: 'none',
                      borderRadius: '11px',
                      padding: '0 14px',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Create
                  </button>
                </form>

                <form onSubmit={joinCircle} style={{ display: 'flex', gap: '8px' }}>
                  <input
                    id="join-circle-code"
                    name="joinCircleCode"
                    style={inputStyle}
                    placeholder="Enter invite code"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                  />
                  <button
                    type="submit"
                    style={{
                      ...touchBtnBase,
                      background: activeAccent.tintBg,
                      color: activeAccent.bright,
                      border: `1px solid ${activeAccent.tintBorder}`,
                      borderRadius: '11px',
                      padding: '0 14px',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Join
                  </button>
                </form>

                {circleMessage && <p style={{ margin: 0, fontSize: '12px', color: activeAccent.softText }}>{circleMessage}</p>}

                {circles.length > 0 && (
                  <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
                    {circles.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCircleId(c.id)}
                        style={{
                          ...touchBtnBase,
                          minHeight: '34px',
                          padding: '0 12px',
                          borderRadius: '999px',
                          flexShrink: 0,
                          border:
                            selectedCircleId === c.id
                              ? `1px solid ${activeAccent.bright}`
                              : `1px solid ${activeTheme.border}`,
                          background:
                            selectedCircleId === c.id ? activeAccent.tintBg : 'rgba(2,6,23,0.45)',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}

                {selectedCircle && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <strong style={{ color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {selectedCircle.name}
                        </strong>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(selectedCircle.invite_code);
                            showToast('Invite code copied');
                          }}
                          style={{
                            ...touchBtnBase,
                            minHeight: '28px',
                            padding: '0 8px',
                            borderRadius: '7px',
                            border: `1px solid ${activeTheme.border}`,
                            background: activeTheme.card,
                            color: activeAccent.bright,
                            fontFamily: 'monospace',
                            fontSize: '11px',
                            flexShrink: 0,
                          }}
                        >
                          {selectedCircle.invite_code}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => leaveCircle(selectedCircle.id, selectedCircle.name)}
                        style={{
                          ...touchBtnBase,
                          minHeight: '30px',
                          padding: '0 10px',
                          borderRadius: '8px',
                          background: 'rgba(248,113,113,0.14)',
                          color: '#f87171',
                          border: '1px solid rgba(248,113,113,0.35)',
                          fontSize: '11px',
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        Leave
                      </button>
                    </div>
                    {members.map((m) => {
                      const count = countCompleted(m.completed);
                      return (
                        <div
                          key={m.user_id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '9px 11px',
                            borderRadius: '11px',
                            background: activeTheme.card,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                            <Avatar
                              name={m.display_name}
                              src={m.avatar_url}
                              size={28}
                              bg={activeAccent.primary}
                              color={activeAccent.ink}
                            />
                            <span style={{ fontSize: '13px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {m.display_name}
                              {m.traveller_mode ? '· Traveller' : ''}
                              {m.menstrual_mode ? '· Cycle' : ''}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                            <span style={{ fontSize: '12px', color: activeAccent.softText, fontVariantNumeric: 'tabular-nums' }}>
                              {count}/5
                            </span>
                            {selectedCircle.created_by === session?.user?.id &&
                              m.user_id !== session?.user?.id && (
                                <button
                                  type="button"
                                  onClick={() => removeMember(selectedCircle.id, m.user_id, m.display_name)}
                                  aria-label={`Remove ${m.display_name}`}
                                  title="Remove member"
                                  style={{
                                    ...touchBtnBase,
                                    background: 'rgba(248,113,113,0.14)',
                                    color: '#f87171',
                                    border: '1px solid rgba(248,113,113,0.35)',
                                    borderRadius: '9px',
                                    fontSize: '17px',
                                    lineHeight: 1,
                                    minWidth: '36px',
                                    minHeight: '36px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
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
        </div>
      )}
    </div>
  );
}
