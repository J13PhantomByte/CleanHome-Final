// ============================================================================
// Supabase Edge Function: admin-auth
// Purpose: Trusted server-side Admin username login resolution and Admin
//          username update with password re-verification and audit logging.
//          Never exposes service_role key or admin email to public clients.
// ============================================================================
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') || '*';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Simple in-memory rate limiter per IP for login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 8) {
    return false;
  }
  entry.count += 1;
  return true;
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

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const body = await req.json();
    const action = body?.action;

    // ------------------------------------------------------------------------
    // ACTION 1: Admin Username + Password Login
    // ------------------------------------------------------------------------
    if (action === 'login') {
      const clientIp = req.headers.get('x-forwarded-for') || 'unknown';
      if (!checkRateLimit(clientIp)) {
        return new Response(
          JSON.stringify({ error: 'Terlalu banyak percobaan masuk. Tunggu 1 menit sebelum mencoba lagi.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const username = String(body?.username || '').trim().toLowerCase();
      const password = String(body?.password || '');

      if (!username || !password) {
        return new Response(JSON.stringify({ error: 'Username dan kata sandi wajib diisi.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Resolve single Admin profile by username and verified role='admin'
      const { data: adminProfile, error: profErr } = await supabaseAdmin
        .from('profiles')
        .select('id, role, username')
        .ilike('username', username)
        .eq('role', 'admin')
        .maybeSingle();

      if (profErr || !adminProfile) {
        return new Response(JSON.stringify({ error: 'Username atau kata sandi Admin salah.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Retrieve internal auth email via Admin API
      const { data: authUserData, error: userErr } = await supabaseAdmin.auth.admin.getUserById(adminProfile.id);
      if (userErr || !authUserData?.user?.email) {
        return new Response(JSON.stringify({ error: 'Username atau kata sandi Admin salah.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Authenticate using anon client with resolved email + password
      const anonClient = createClient(supabaseUrl, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      const { data: signInData, error: signInErr } = await anonClient.auth.signInWithPassword({
        email: authUserData.user.email,
        password,
      });

      if (signInErr || !signInData.session) {
        return new Response(JSON.stringify({ error: 'Username atau kata sandi Admin salah.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await supabaseAdmin.from('admin_logs').insert({
        admin_id: adminProfile.id,
        action: 'ADMIN_LOGIN',
        description: `Admin (${adminProfile.username}) berhasil masuk ke dashboard.`,
      });

      return new Response(
        JSON.stringify({
          access_token: signInData.session.access_token,
          refresh_token: signInData.session.refresh_token,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // ------------------------------------------------------------------------
    // ACTION 2: Admin Update Username (Requires valid Admin JWT + Password re-auth)
    // ------------------------------------------------------------------------
    if (action === 'update_username') {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'Sesi otentikasi Admin diperlukan.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const token = authHeader.replace('Bearer ', '');
      const { data: callerData, error: callerErr } = await supabaseAdmin.auth.getUser(token);
      if (callerErr || !callerData?.user) {
        return new Response(JSON.stringify({ error: 'Sesi tidak valid atau telah berakhir.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Verify caller is strictly Admin in profiles table
      const { data: adminProfile } = await supabaseAdmin
        .from('profiles')
        .select('id, role, username')
        .eq('id', callerData.user.id)
        .eq('role', 'admin')
        .maybeSingle();

      if (!adminProfile) {
        return new Response(JSON.stringify({ error: 'Akses ditolak.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const newUsername = String(body?.newUsername || '').trim().toLowerCase();
      const currentPassword = String(body?.currentPassword || '');

      if (!/^[a-z0-9._-]{4,32}$/.test(newUsername)) {
        return new Response(
          JSON.stringify({ error: 'Username harus 4 sampai 32 karakter (huruf kecil, angka, titik, garis bawah, atau strip).' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Re-authenticate with current password before sensitive credential update
      const anonClient = createClient(supabaseUrl, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: reAuthErr } = await anonClient.auth.signInWithPassword({
        email: callerData.user.email!,
        password: currentPassword,
      });

      if (reAuthErr) {
        return new Response(JSON.stringify({ error: 'Kata sandi saat ini tidak sesuai.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Update username with unique constraint enforcement
      const { error: updateErr } = await supabaseAdmin
        .from('profiles')
        .update({ username: newUsername })
        .eq('id', adminProfile.id);

      if (updateErr) {
        const isDuplicate = updateErr.code === '23505';
        return new Response(
          JSON.stringify({
            error: isDuplicate ? 'Username tersebut sudah digunakan.' : 'Gagal memperbarui username Admin.',
          }),
          { status: isDuplicate ? 409 : 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await supabaseAdmin.from('admin_logs').insert({
        admin_id: adminProfile.id,
        action: 'ADMIN_UPDATE_USERNAME',
        description: `Username Admin diubah dari "${adminProfile.username || '-'}" menjadi "${newUsername}".`,
      });

      return new Response(JSON.stringify({ success: true, username: newUsername }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Aksi tidak dikenali.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Terjadi kesalahan saat memproses autentikasi.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
