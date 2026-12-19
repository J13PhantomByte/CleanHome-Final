import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured, googleClientId, sanitizeErrorMessage } from '../../lib/supabase';
import {
  upsertLocalProfile,
  getLocalProfiles,
  ADMIN_TOKEN_STORAGE_KEY,
  broadcastRealtimeEvent,
} from '../../services/cleanhomeApi';
import { Profile, UserRole } from '../../types';

interface StoredLocalAccount {
  id: string;
  email: string;
  username?: string | null;
  passwordHash?: string;
  provider: 'email' | 'google';
  role: UserRole;
  fullName: string;
  phone: string | null;
  address: string | null;
  avatarUrl?: string | null;
  createdAt: string;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  session: Session | null;
  role: UserRole | null;
  isAdmin: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  hasGoogleClientId: boolean;
  hasPreviewAdminAccount: boolean;
  signUp: (params: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
  }) => Promise<{ error: string | null; requiresVerification: boolean }>;
  signIn: (email: string, password: string, rememberMe?: boolean) => Promise<{ error: string | null; role?: UserRole }>;
  registerWithGoogle: (previewEmail?: string, previewName?: string) => Promise<{ error: string | null; alreadyRegistered?: boolean }>;
  loginWithGoogle: (previewEmail?: string) => Promise<{ error: string | null }>;
  loginAsAdmin: (username: string, password: string) => Promise<{ error: string | null }>;
  initializePreviewAdmin: (params: {
    username: string;
    password: string;
    fullName: string;
  }) => Promise<{ error: string | null }>;
  updateAdminUsername: (newUsername: string, currentPassword: string) => Promise<{ error: string | null }>;
  updateAdminPassword: (currentPassword: string, newPassword: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  updateProfile: (data: { fullName: string; phone?: string; address?: string }) => Promise<{ error: string | null }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LS_SESSION_USER = 'cleanhome_v2_session_user';
const LS_ACCOUNTS_REGISTRY = 'cleanhome_v2_accounts_registry';
const DEFAULT_ADMIN_ID = 'admin-primary-001';

async function hashPasswordLocal(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readLocalAccounts(): StoredLocalAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_ACCOUNTS_REGISTRY);
    return raw ? (JSON.parse(raw) as StoredLocalAccount[]) : [];
  } catch {
    return [];
  }
}

function writeLocalAccounts(accounts: StoredLocalAccount[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(LS_ACCOUNTS_REGISTRY, JSON.stringify(accounts));
}

async function ensureDefaultLocalAdmin(): Promise<StoredLocalAccount[]> {
  const accounts = readLocalAccounts();
  if (accounts.some((a) => a.role === 'admin')) {
    return accounts;
  }
  const passwordHash = await hashPasswordLocal('admin', DEFAULT_ADMIN_ID);
  const defaultAdmin: StoredLocalAccount = {
    id: DEFAULT_ADMIN_ID,
    email: 'admin@cleanhome.local',
    username: 'admin',
    passwordHash,
    provider: 'email',
    role: 'admin',
    fullName: 'Pengelola CleanHome',
    phone: null,
    address: null,
    createdAt: new Date().toISOString(),
  };
  const next = [...accounts, defaultAdmin];
  writeLocalAccounts(next);
  return next;
}

function accountToUser(acc: StoredLocalAccount): User {
  return {
    id: acc.id,
    email: acc.email,
    user_metadata: {
      full_name: acc.fullName,
      avatar_url: acc.avatarUrl || null,
    },
    app_metadata: { provider: acc.provider },
    aud: 'authenticated',
    created_at: acc.createdAt,
  } as unknown as User;
}

function accountToProfile(acc: StoredLocalAccount): Profile {
  return {
    id: acc.id,
    email: acc.email,
    full_name: acc.fullName,
    username: acc.username || null,
    phone: acc.phone,
    address: acc.address,
    avatar_url: acc.avatarUrl || null,
    role: acc.role,
    created_at: acc.createdAt,
    updated_at: new Date().toISOString(),
  };
}

function adminPayloadToState(admin: {
  id: string;
  username: string;
  full_name: string;
  updated_at?: string;
}): { user: User; profile: Profile } {
  const now = admin.updated_at || new Date().toISOString();
  const user = {
    id: admin.id,
    email: `${admin.username}@admin.cleanhome.local`,
    user_metadata: { full_name: admin.full_name },
    app_metadata: { provider: 'admin' },
    aud: 'authenticated',
    created_at: now,
  } as unknown as User;

  const profile: Profile = {
    id: admin.id,
    email: `${admin.username}@admin.cleanhome.local`,
    full_name: admin.full_name,
    username: admin.username,
    phone: null,
    address: null,
    avatar_url: null,
    role: 'admin',
    created_at: now,
    updated_at: now,
  };

  return { user, profile };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasPreviewAdminAccount] = useState<boolean>(true);

  const fetchLiveProfile = useCallback(async (userId: string): Promise<Profile | null> => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, username, phone, address, avatar_url, role, created_at, updated_at')
        .eq('id', userId)
        .single();

      if (!error && data) {
        const typedProfile = data as Profile;
        setProfile(typedProfile);
        return typedProfile;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const syncAdminFromToken = useCallback(async () => {
    if (!isSupabaseConfigured) {
      const savedRaw =
        localStorage.getItem(LS_SESSION_USER) || sessionStorage.getItem(LS_SESSION_USER);
      if (!savedRaw) return;
      try {
        const parsed = JSON.parse(savedRaw) as { id: string };
        const acc = readLocalAccounts().find((a) => a.id === parsed.id);
        if (acc && acc.role === 'admin') {
          setUser(accountToUser(acc));
          setProfile(accountToProfile(acc));
        }
      } catch {
        // ignore
      }
      return;
    }

    const token = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    if (!token) return;
    try {
      const { data, error } = await supabase.rpc('admin_validate_session', { p_token: token });
      if (!error && data) {
        const mapped = adminPayloadToState(
          data as { id: string; username: string; full_name: string; updated_at?: string }
        );
        setUser(mapped.user);
        setProfile(mapped.profile);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    if (!isSupabaseConfigured) {
      const initLocal = async () => {
        const accounts = await ensureDefaultLocalAdmin();
        if (!mounted) return;

        const savedSessionRaw =
          localStorage.getItem(LS_SESSION_USER) || sessionStorage.getItem(LS_SESSION_USER);
        if (savedSessionRaw) {
          try {
            const parsedId = JSON.parse(savedSessionRaw) as { id: string };
            const acc = accounts.find((a) => a.id === parsedId.id);
            if (acc) {
              setUser(accountToUser(acc));
              const prof = accountToProfile(acc);
              setProfile(prof);
              upsertLocalProfile(prof);
            } else {
              localStorage.removeItem(LS_SESSION_USER);
              sessionStorage.removeItem(LS_SESSION_USER);
            }
          } catch {
            localStorage.removeItem(LS_SESSION_USER);
            sessionStorage.removeItem(LS_SESSION_USER);
          }
        }
        setIsLoading(false);
      };

      initLocal();

      // Realtime sync for admin username/password changes across tabs
      const handleRealtime = (ev: Event) => {
        const detail = (ev as CustomEvent)?.detail;
        if (detail?.event === 'admin_credentials_changed') {
          syncAdminFromToken();
        }
      };
      const handleStorage = (ev: StorageEvent) => {
        if (ev.key === LS_ACCOUNTS_REGISTRY) {
          syncAdminFromToken();
        }
      };
      window.addEventListener('cleanhome:realtime', handleRealtime);
      window.addEventListener('storage', handleStorage);

      return () => {
        mounted = false;
        window.removeEventListener('cleanhome:realtime', handleRealtime);
        window.removeEventListener('storage', handleStorage);
      };
    }

    const initLiveAuth = async () => {
      try {
        // 1. Check active Admin session token first
        const savedAdminToken = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
        if (savedAdminToken) {
          const { data: adminData, error: adminErr } = await supabase.rpc('admin_validate_session', {
            p_token: savedAdminToken,
          });
          if (!adminErr && adminData && mounted) {
            const mapped = adminPayloadToState(
              adminData as { id: string; username: string; full_name: string; updated_at?: string }
            );
            setUser(mapped.user);
            setProfile(mapped.profile);
            setIsLoading(false);
            return;
          } else {
            localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
          }
        }

        // 2. Otherwise check Supabase Auth customer session (Email or Google OAuth)
        const {
          data: { session: liveSession },
        } = await supabase.auth.getSession();

        if (mounted) {
          setSession(liveSession);
          setUser(liveSession?.user ?? null);
          if (liveSession?.user) {
            await fetchLiveProfile(liveSession.user.id);
          }
        }
      } catch {
        // Safe non-disclosing recovery
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    initLiveAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
      // Do not overwrite an active Admin token session if customer auth emits SIGNED_OUT
      if (!nextSession && localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)) {
        return;
      }
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
        await fetchLiveProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
      setIsLoading(false);
    });

    // Listen to cross-tab and same-tab admin credential updates in real time
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel('cleanhome_v2_realtime_bus');
        bc.onmessage = (ev) => {
          if (ev.data?.event === 'admin_credentials_changed') {
            syncAdminFromToken();
          }
        };
      } catch {
        // ignore
      }
    }
    const handleRealtime = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.event === 'admin_credentials_changed') {
        syncAdminFromToken();
      }
    };
    window.addEventListener('cleanhome:realtime', handleRealtime);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      if (bc) bc.close();
      window.removeEventListener('cleanhome:realtime', handleRealtime);
    };
  }, [fetchLiveProfile, syncAdminFromToken]);

  const persistLocalSession = (acc: StoredLocalAccount, remember = true) => {
    const u = accountToUser(acc);
    const p = accountToProfile(acc);
    setUser(u);
    setProfile(p);
    upsertLocalProfile(p);
    const serialized = JSON.stringify({ id: acc.id });
    if (remember) {
      localStorage.setItem(LS_SESSION_USER, serialized);
      sessionStorage.removeItem(LS_SESSION_USER);
    } else {
      sessionStorage.setItem(LS_SESSION_USER, serialized);
      localStorage.removeItem(LS_SESSION_USER);
    }
  };

  // ==========================================================================
  // CUSTOMER EMAIL & PASSWORD REGISTER
  // ==========================================================================
  const signUp: AuthContextType['signUp'] = async ({ email, password, fullName, phone }) => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!isSupabaseConfigured) {
      const accounts = await ensureDefaultLocalAdmin();
      if (accounts.some((a) => a.email.toLowerCase() === normalizedEmail)) {
        return {
          error: 'Alamat email ini sudah terdaftar. Silakan masuk menggunakan akun Anda.',
          requiresVerification: false,
        };
      }

      const id = 'cust-' + Math.random().toString(36).substring(2, 10);
      const passwordHash = await hashPasswordLocal(password, id);
      const newAcc: StoredLocalAccount = {
        id,
        email: normalizedEmail,
        username: null,
        passwordHash,
        provider: 'email',
        role: 'customer',
        fullName: fullName.trim(),
        phone: phone.trim(),
        address: null,
        createdAt: new Date().toISOString(),
      };
      writeLocalAccounts([...accounts, newAcc]);
      persistLocalSession(newAcc, true);
      return { error: null, requiresVerification: false };
    }

    try {
      const emailRedirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          ...(emailRedirectTo ? { emailRedirectTo } : {}),
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
          },
        },
      });

      if (error) {
        return { error: sanitizeErrorMessage(error), requiresVerification: false };
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          error: 'Alamat email ini sudah terdaftar. Silakan masuk.',
          requiresVerification: false,
        };
      }

      const requiresVerification = Boolean(data.user && !data.session);
      if (data.session?.user) {
        localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
        setSession(data.session);
        setUser(data.session.user);
        const { error: profileError } = await supabase
          .from('profiles')
          .update({ full_name: fullName.trim(), phone: phone.trim() })
          .eq('id', data.session.user.id);
        // Trigger handle_new_user initializes the profile row; ignore non-fatal update errors here
        void profileError;
        await fetchLiveProfile(data.session.user.id);
      }

      return { error: null, requiresVerification };
    } catch (err) {
      return { error: sanitizeErrorMessage(err), requiresVerification: false };
    }
  };

  // ==========================================================================
  // CUSTOMER EMAIL & PASSWORD LOGIN
  // ==========================================================================
  const signIn: AuthContextType['signIn'] = async (email, password, rememberMe = true) => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!isSupabaseConfigured) {
      const accounts = await ensureDefaultLocalAdmin();
      const found = accounts.find(
        (a) => a.email.toLowerCase() === normalizedEmail && a.provider === 'email' && a.role === 'customer'
      );
      if (!found || !found.passwordHash) {
        return { error: 'Email atau kata sandi yang Anda masukkan salah.' };
      }
      const computed = await hashPasswordLocal(password, found.id);
      if (computed !== found.passwordHash) {
        return { error: 'Email atau kata sandi yang Anda masukkan salah.' };
      }
      persistLocalSession(found, rememberMe);
      return { error: null, role: found.role };
    }

    try {
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        return { error: sanitizeErrorMessage(error) };
      }

      const loadedProfile = data.user ? await fetchLiveProfile(data.user.id) : null;
      return { error: null, role: loadedProfile?.role || 'customer' };
    } catch (err) {
      return { error: sanitizeErrorMessage(err) };
    }
  };

  // ==========================================================================
  // STANDARD GOOGLE OAUTH (Langsung jalan via Supabase Auth tanpa Edge Functions)
  // ==========================================================================
  const signInWithGoogleStandard = async (
    previewEmail?: string,
    previewName?: string
  ): Promise<{ error: string | null; alreadyRegistered?: boolean }> => {
    if (!isSupabaseConfigured) {
      const email = (previewEmail || '').trim().toLowerCase();
      if (!email || !email.includes('@')) {
        return { error: 'Masukkan alamat email Google yang valid.' };
      }
      const accounts = await ensureDefaultLocalAdmin();
      const existing = accounts.find((a) => a.email.toLowerCase() === email && a.role === 'customer');
      if (existing) {
        persistLocalSession(existing, true);
        return { error: null, alreadyRegistered: true };
      }

      const newAcc: StoredLocalAccount = {
        id: 'gcust-' + Math.random().toString(36).substring(2, 10),
        email,
        username: null,
        provider: 'google',
        role: 'customer',
        fullName: (previewName || email.split('@')[0]).trim(),
        phone: null,
        address: null,
        createdAt: new Date().toISOString(),
      };
      writeLocalAccounts([...accounts, newAcc]);
      persistLocalSession(newAcc, true);
      return { error: null, alreadyRegistered: false };
    }

    try {
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/dashboard`,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        return { error: sanitizeErrorMessage(error) };
      }
      return { error: null };
    } catch (err) {
      return { error: sanitizeErrorMessage(err) };
    }
  };

  const registerWithGoogle: AuthContextType['registerWithGoogle'] = async (
    previewEmail,
    previewName
  ) => signInWithGoogleStandard(previewEmail, previewName);

  const loginWithGoogle: AuthContextType['loginWithGoogle'] = async (previewEmail) => {
    const res = await signInWithGoogleStandard(previewEmail);
    return { error: res.error };
  };

  // ==========================================================================
  // ADMIN LOGIN (Default: username "admin" | password "admin", ubah real-time di dashboard)
  // ==========================================================================
  const initializePreviewAdmin: AuthContextType['initializePreviewAdmin'] = async () => {
    await ensureDefaultLocalAdmin();
    return { error: null };
  };

  const loginAsAdmin: AuthContextType['loginAsAdmin'] = async (username, password) => {
    const cleanUsername = username.trim().toLowerCase();

    if (!isSupabaseConfigured) {
      const accounts = await ensureDefaultLocalAdmin();
      const adminAcc = accounts.find(
        (a) => a.role === 'admin' && (a.username || '').toLowerCase() === cleanUsername
      );
      if (!adminAcc || !adminAcc.passwordHash) {
        return { error: 'Username atau kata sandi Admin salah.' };
      }
      const computed = await hashPasswordLocal(password, adminAcc.id);
      if (computed !== adminAcc.passwordHash) {
        return { error: 'Username atau kata sandi Admin salah.' };
      }
      persistLocalSession(adminAcc, true);
      return { error: null };
    }

    try {
      const { data, error } = await supabase.rpc('admin_login', {
        p_username: cleanUsername,
        p_password: password,
      });

      if (error || !data?.token || !data?.admin) {
        return { error: sanitizeErrorMessage(error || 'Username atau kata sandi Admin salah.') };
      }

      // Sign out any previous customer Supabase session cleanly before activating Admin session
      await supabase.auth.signOut().catch(() => {});
      localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, String(data.token));
      const mapped = adminPayloadToState(
        data.admin as { id: string; username: string; full_name: string; updated_at?: string }
      );
      setSession(null);
      setUser(mapped.user);
      setProfile(mapped.profile);
      return { error: null };
    } catch (err) {
      return { error: sanitizeErrorMessage(err) };
    }
  };

  const updateAdminUsername: AuthContextType['updateAdminUsername'] = async (
    newUsername,
    currentPassword
  ) => {
    if (!user || profile?.role !== 'admin') {
      return { error: 'Akses ditolak.' };
    }
    const cleanNew = newUsername.trim().toLowerCase();

    if (!isSupabaseConfigured) {
      const accounts = await ensureDefaultLocalAdmin();
      const idx = accounts.findIndex((a) => a.id === user.id && a.role === 'admin');
      if (idx < 0) return { error: 'Akun Admin tidak ditemukan.' };

      const computed = await hashPasswordLocal(currentPassword, accounts[idx].id);
      if (computed !== accounts[idx].passwordHash) {
        return { error: 'Kata sandi saat ini tidak sesuai.' };
      }

      accounts[idx] = { ...accounts[idx], username: cleanNew };
      writeLocalAccounts(accounts);
      const updatedProfile = accountToProfile(accounts[idx]);
      setProfile(updatedProfile);
      upsertLocalProfile(updatedProfile);
      broadcastRealtimeEvent('admin_credentials_changed', { username: cleanNew });
      return { error: null };
    }

    try {
      const token = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
      if (!token) return { error: 'Sesi Admin telah berakhir. Silakan masuk ulang.' };

      const { data, error } = await supabase.rpc('admin_update_credentials', {
        p_token: token,
        p_current_password: currentPassword,
        p_new_username: cleanNew,
        p_new_password: null,
      });

      if (error || !data) {
        return { error: sanitizeErrorMessage(error) };
      }

      const mapped = adminPayloadToState(
        data as { id: string; username: string; full_name: string; updated_at?: string }
      );
      setUser(mapped.user);
      setProfile(mapped.profile);
      broadcastRealtimeEvent('admin_credentials_changed', { username: cleanNew });
      return { error: null };
    } catch (err) {
      return { error: sanitizeErrorMessage(err) };
    }
  };

  const updateAdminPassword: AuthContextType['updateAdminPassword'] = async (
    currentPassword,
    newPassword
  ) => {
    if (!user || profile?.role !== 'admin') {
      return { error: 'Akses ditolak.' };
    }

    if (!isSupabaseConfigured) {
      const accounts = await ensureDefaultLocalAdmin();
      const idx = accounts.findIndex((a) => a.id === user.id && a.role === 'admin');
      if (idx < 0) return { error: 'Akun Admin tidak ditemukan.' };
      const computed = await hashPasswordLocal(currentPassword, accounts[idx].id);
      if (computed !== accounts[idx].passwordHash) {
        return { error: 'Kata sandi saat ini tidak sesuai.' };
      }
      accounts[idx] = {
        ...accounts[idx],
        passwordHash: await hashPasswordLocal(newPassword, accounts[idx].id),
      };
      writeLocalAccounts(accounts);
      broadcastRealtimeEvent('admin_credentials_changed');
      return { error: null };
    }

    try {
      const token = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
      if (!token) return { error: 'Sesi Admin telah berakhir. Silakan masuk ulang.' };

      const { error } = await supabase.rpc('admin_update_credentials', {
        p_token: token,
        p_current_password: currentPassword,
        p_new_username: null,
        p_new_password: newPassword,
      });

      if (error) return { error: sanitizeErrorMessage(error) };
      broadcastRealtimeEvent('admin_credentials_changed');
      return { error: null };
    } catch (err) {
      return { error: sanitizeErrorMessage(err) };
    }
  };

  const signOut = async () => {
    if (isSupabaseConfigured) {
      const token = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
      if (token) {
        try {
          await supabase.rpc('admin_logout', { p_token: token });
        } catch {
          // ignore
        }
        localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      }
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore
      }
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    localStorage.removeItem(LS_SESSION_USER);
    sessionStorage.removeItem(LS_SESSION_USER);
    localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  };

  const requestPasswordReset = async (email: string) => {
    if (!isSupabaseConfigured) {
      return { error: null };
    }
    try {
      await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      return { error: null };
    } catch {
      return { error: null };
    }
  };

  const updatePassword = async (password: string) => {
    if (!isSupabaseConfigured) {
      return { error: null };
    }
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return { error: sanitizeErrorMessage(error) };
      return { error: null };
    } catch (err) {
      return { error: sanitizeErrorMessage(err) };
    }
  };

  const updateProfile: AuthContextType['updateProfile'] = async (data) => {
    if (!user || !profile) return { error: 'Anda harus masuk terlebih dahulu.' };

    const updatedProfile: Profile = {
      ...profile,
      full_name: data.fullName.trim(),
      phone: data.phone?.trim() || null,
      address: data.address?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    if (!isSupabaseConfigured) {
      const accounts = readLocalAccounts();
      const idx = accounts.findIndex((a) => a.id === user.id);
      if (idx >= 0) {
        accounts[idx] = {
          ...accounts[idx],
          fullName: updatedProfile.full_name,
          phone: updatedProfile.phone,
          address: updatedProfile.address,
        };
        writeLocalAccounts(accounts);
      }
      setProfile(updatedProfile);
      upsertLocalProfile(updatedProfile);
      return { error: null };
    }

    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: updatedProfile.full_name,
          phone: updatedProfile.phone,
          address: updatedProfile.address,
        })
        .eq('id', user.id);

      if (error) return { error: sanitizeErrorMessage(error) };
      setProfile(updatedProfile);
      return { error: null };
    } catch (err) {
      return { error: sanitizeErrorMessage(err) };
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured && getLocalProfiles().length === 0) {
      const accs = readLocalAccounts();
      accs.forEach((a) => upsertLocalProfile(accountToProfile(a)));
    }
  }, []);

  const role: UserRole | null = profile?.role ?? null;
  const isAdmin = role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        role,
        isAdmin,
        isLoading,
        isConfigured: isSupabaseConfigured,
        hasGoogleClientId: Boolean(googleClientId),
        hasPreviewAdminAccount,
        signUp,
        signIn,
        registerWithGoogle,
        loginWithGoogle,
        loginAsAdmin,
        initializePreviewAdmin,
        updateAdminUsername,
        updateAdminPassword,
        signOut,
        requestPasswordReset,
        updatePassword,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
