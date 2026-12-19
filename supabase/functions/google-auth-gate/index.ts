// ============================================================================
// Supabase Edge Function: google-auth-gate
// Purpose: Cryptographically verifies Google ID Token and separates
//          Google Login (existing users only) from Google Register (issues a
//          short-lived, single-use server permit consumed by Auth Hook).
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') || '*';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface GateRequest {
  mode: 'login' | 'register';
  idToken: string;
  nonce?: string;
}

interface GoogleTokenInfo {
  iss?: string;
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: string | boolean;
  exp?: string;
  nonce?: string;
  name?: string;
  picture?: string;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyGoogleIdToken(idToken: string, expectedNonce?: string): Promise<GoogleTokenInfo> {
  const googleClientId = Deno.env.get('GOOGLE_CLIENT_ID');
  if (!googleClientId) {
    throw new Error('Server Google OAuth client configuration is missing.');
  }

  // Verify token signature, expiration, and claims directly against Google's tokeninfo endpoint
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  if (!res.ok) {
    throw new Error('Token Google tidak valid atau sudah kedaluwarsa.');
  }

  const info = (await res.json()) as GoogleTokenInfo;

  // 1. Validate Issuer
  if (info.iss !== 'https://accounts.google.com' && info.iss !== 'accounts.google.com') {
    throw new Error('Penerbit token Google tidak valid.');
  }

  // 2. Validate Audience
  if (info.aud !== googleClientId) {
    throw new Error('Audience token Google tidak sesuai dengan aplikasi CleanHome.');
  }

  // 3. Validate Expiration
  const expSec = Number(info.exp || 0);
  if (!expSec || expSec * 1000 <= Date.now()) {
    throw new Error('Token Google telah kedaluwarsa.');
  }

  // 4. Validate Email Verified
  const emailVerified = info.email_verified === true || info.email_verified === 'true';
  if (!emailVerified || !info.email || !info.sub) {
    throw new Error('Email akun Google belum terverifikasi.');
  }

  // 5. Validate Nonce if supplied
  if (expectedNonce && info.nonce) {
    const hashedExpected = await sha256Hex(expectedNonce);
    if (info.nonce !== expectedNonce && info.nonce !== hashedExpected) {
      throw new Error('Nonce verifikasi keamanan Google tidak cocok.');
    }
  }

  return info;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Metode tidak diizinkan.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = (await req.json()) as GateRequest;
    if (!body?.idToken || (body.mode !== 'login' && body.mode !== 'register')) {
      return new Response(JSON.stringify({ error: 'Permintaan otentikasi Google tidak lengkap.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const tokenInfo = await verifyGoogleIdToken(body.idToken, body.nonce);
    const verifiedEmail = tokenInfo.email!.trim().toLowerCase();

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // Check if an account already exists in auth.users by verified email
    const { data: usersPage, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });

    if (listErr) {
      return new Response(JSON.stringify({ error: 'Gagal memverifikasi status akun.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const existingUser = usersPage.users.find(
      (u: { email?: string }) => (u.email || '').trim().toLowerCase() === verifiedEmail
    );

    // LOGIN MODE: Strictly reject unregistered Google accounts
    if (body.mode === 'login') {
      if (!existingUser) {
        return new Response(
          JSON.stringify({
            allowed: false,
            error: 'Akun Google ini belum terdaftar. Silakan daftar terlebih dahulu.',
          }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          allowed: true,
          alreadyRegistered: true,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // REGISTER MODE: If already exists, prevent duplicate creation and allow sign in
    if (existingUser) {
      return new Response(
        JSON.stringify({
          allowed: true,
          alreadyRegistered: true,
          message: 'Akun sudah terdaftar, melanjutkan proses masuk tanpa duplikasi.',
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Issue short-lived (120 seconds), single-use permit bound to verified email + Google sub
    const expiresAt = new Date(Date.now() + 120 * 1000).toISOString();
    const { error: permitErr } = await supabaseAdmin.from('google_registration_permits').insert({
      email: verifiedEmail,
      google_sub: tokenInfo.sub!,
      nonce: body.nonce || crypto.randomUUID(),
      expires_at: expiresAt,
    });

    if (permitErr) {
      return new Response(JSON.stringify({ error: 'Gagal menerbitkan izin registrasi sementara.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({
        allowed: true,
        alreadyRegistered: false,
        permitExpiresAt: expiresAt,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const safeMsg = err instanceof Error ? err.message : 'Verifikasi Google gagal.';
    return new Response(JSON.stringify({ allowed: false, error: safeMsg }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
