import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface NudgeRecord {
  id?: string;
  circle_id?: string;
  from_user_id?: string;
  to_user_id?: string;
  prayer_name?: string;
  prayer_date?: string;
}

interface WebhookPayload {
  type?: string;
  table?: string;
  record?: NudgeRecord;
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const FIREBASE_SA_RAW = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON') ?? '';

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToPkcs8(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsignedToken = `${header}.${claim}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsignedToken)
  );

  const jwt = `${unsignedToken}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`OAuth token exchange failed: ${tokenRes.status} ${errText}`);
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new Error('Missing access_token in Google OAuth response');
  }
  return tokenJson.access_token;
}

function formatPrayerName(prayerName?: string): string {
  if (!prayerName) return 'prayer';
  return prayerName.charAt(0).toUpperCase() + prayerName.slice(1);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  if (!SUPABASE_URL || !SERVICE_ROLE_KEY || !FIREBASE_SA_RAW) {
    return new Response(
      JSON.stringify({ error: 'Missing required Edge Function environment variables' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  let payload: WebhookPayload;
  try {
    payload = (await req.json()) as WebhookPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const record = payload.record;
  const recipientId = record?.to_user_id;
  if (!recipientId) {
    return new Response(JSON.stringify({ ok: true, skipped: 'no to_user_id' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const { data: tokens, error: tokenErr } = await supabase
    .from('device_tokens')
    .select('id, token')
    .eq('user_id', recipientId)
    .eq('platform', 'android');

  if (tokenErr) {
    return new Response(JSON.stringify({ error: tokenErr.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!tokens || tokens.length === 0) {
    return new Response(JSON.stringify({ ok: true, sent: 0, reason: 'no device tokens' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let senderName = 'Your circle';
  if (record?.from_user_id) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name')
      .eq('id', record.from_user_id)
      .maybeSingle();
    if (profile?.display_name) senderName = profile.display_name;
  }

  const sa = JSON.parse(FIREBASE_SA_RAW) as ServiceAccount;
  const accessToken = await getGoogleAccessToken(sa);
  const fcmUrl = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

  const prayerLabel = formatPrayerName(record?.prayer_name);
  const title = 'Prayer Reminder';
  const body = `${senderName} reminded you to pray ${prayerLabel}.`;

  const results: Array<{ tokenId: string; ok: boolean; status: number; detail?: string }> = [];

  for (const row of tokens) {
    const res = await fetch(fcmUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: row.token,
          notification: { title, body },
          android: {
            priority: 'high',
            notification: {
              channel_id: 'prayer-times',
              sound: 'default',
            },
          },
          data: {
            prayer_name: String(record?.prayer_name ?? ''),
            prayer_date: String(record?.prayer_date ?? ''),
            from_user_id: String(record?.from_user_id ?? ''),
          },
        },
      }),
    });

    const text = await res.text();
    results.push({
      tokenId: row.id,
      ok: res.ok,
      status: res.status,
      detail: res.ok ? undefined : text.slice(0, 300),
    });

    // Clean up stale/unregistered tokens automatically
    if (!res.ok && text.includes('UNREGISTERED')) {
      await supabase.from('device_tokens').delete().eq('id', row.id);
    }
  }

  return new Response(JSON.stringify({ ok: true, results }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
