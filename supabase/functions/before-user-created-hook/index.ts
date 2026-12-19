// ============================================================================
// Supabase Auth Hook: before-user-created-hook
// Purpose: Blocks automatic user creation for Google provider unless a valid,
//          unexpired, single-use server permit exists in google_registration_permits.
//          Normal Email/Password registration remains fully functional.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface BeforeUserCreatedPayload {
  user?: {
    email?: string;
    app_metadata?: {
      provider?: string;
      providers?: string[];
    };
    identities?: Array<{ provider?: string }>;
  };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: { http_code: 405, message: 'Method not allowed' } }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Verify shared hook secret when configured
  const expectedSecret = Deno.env.get('BEFORE_USER_CREATED_HOOK_SECRET');
  if (expectedSecret) {
    const incomingSecret = req.headers.get('x-hook-secret') || req.headers.get('authorization')?.replace('Bearer ', '');
    if (incomingSecret !== expectedSecret) {
      return new Response(
        JSON.stringify({ error: { http_code: 401, message: 'Unauthorized hook caller.' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  try {
    const payload = (await req.json()) as BeforeUserCreatedPayload;
    const provider = payload.user?.app_metadata?.provider || payload.user?.identities?.[0]?.provider || 'email';
    const email = (payload.user?.email || '').trim().toLowerCase();

    // Allow standard email/password registration without Google permit
    if (provider !== 'google') {
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (!email) {
      return new Response(
        JSON.stringify({
          error: {
            http_code: 403,
            message: 'Email Google tidak valid untuk registrasi.',
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // Find valid, unused, unexpired registration permit issued exclusively by google-auth-gate
    const nowIso = new Date().toISOString();
    const { data: permit, error: permitErr } = await supabaseAdmin
      .from('google_registration_permits')
      .select('id, email, expires_at')
      .eq('email', email)
      .is('used_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (permitErr || !permit) {
      return new Response(
        JSON.stringify({
          error: {
            http_code: 403,
            message: 'Akun Google ini belum terdaftar. Silakan daftar terlebih dahulu.',
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Atomically consume permit so it cannot be reused
    const { error: consumeErr } = await supabaseAdmin
      .from('google_registration_permits')
      .update({ used_at: nowIso })
      .eq('id', permit.id)
      .is('used_at', null);

    if (consumeErr) {
      return new Response(
        JSON.stringify({
          error: {
            http_code: 403,
            message: 'Izin registrasi Google sudah digunakan atau tidak valid.',
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Permit valid and consumed: allow Supabase Auth to create the new Google Customer account
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(
      JSON.stringify({
        error: {
          http_code: 403,
          message: 'Registrasi Google tidak dapat diproses saat ini.',
        },
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    );
  }
});
