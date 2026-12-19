import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { App } from '../src/App';
import { AuthProvider, useAuth } from '../src/features/auth/AuthContext';
import { RegisterPage } from '../src/pages/RegisterPage';

const fillRegisterForm = (overrides?: Partial<Record<string, string>>) => {
  const fullName = overrides?.fullName ?? 'Nadia Kusuma';
  const email = overrides?.email ?? 'nadia.test@example.com';
  const phone = overrides?.phone ?? '081234567890';
  const password = overrides?.password ?? 'Password123';
  const confirmPassword = overrides?.confirmPassword ?? password;

  fireEvent.change(screen.getByLabelText(/Nama Lengkap/i), { target: { value: fullName } });
  fireEvent.change(screen.getByLabelText(/Alamat Email/i), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/Nomor Telepon/i), { target: { value: phone } });
  fireEvent.change(screen.getByLabelText(/^Kata Sandi/i), { target: { value: password } });
  fireEvent.change(screen.getByLabelText(/Konfirmasi Kata Sandi/i), {
    target: { value: confirmPassword },
  });
  const terms = screen.getByRole('checkbox');
  if (!(terms as HTMLInputElement).checked) {
    fireEvent.click(terms);
  }
};

describe('Manual Registration Flow & Duplicate-Submit Protection', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.pushState({}, '', '/register');
    vi.restoreAllMocks();
  });

  it('registers a new customer, persists session after refresh, and preserves Google button', async () => {
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Buat Akun Pelanggan/i })).toBeDefined();
    });
    expect(screen.getByRole('button', { name: /Daftar dengan Google/i })).toBeDefined();

    fillRegisterForm();
    fireEvent.click(screen.getByRole('button', { name: /Buat Akun/i }));

    await waitFor(() => {
      expect(window.location.pathname).toBe('/dashboard');
    });

    // Simulate full page refresh and verify session persists
    unmount();
    render(<App />);
    await waitFor(() => {
      expect(window.location.pathname).toBe('/dashboard');
    });
  });

  it('rejects duplicate email registration clearly', async () => {
    const { unmount } = render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Buat Akun/i })).toBeDefined();
    });

    fillRegisterForm({ email: 'duplikat@example.com' });
    fireEvent.click(screen.getByRole('button', { name: /Buat Akun/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe('/dashboard');
    });
    unmount();

    // Clear active session (keeping accounts registry) and try registering same email again
    localStorage.removeItem('cleanhome_v2_session_user');
    sessionStorage.removeItem('cleanhome_v2_session_user');
    window.history.pushState({}, '', '/register');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Buat Akun/i })).toBeDefined();
    });
    fillRegisterForm({ email: 'duplikat@example.com' });
    fireEvent.click(screen.getByRole('button', { name: /Buat Akun/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('sudah terdaftar');
    });
  });

  it('rejects weak password before making any signup request', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Buat Akun/i })).toBeDefined();
    });

    fillRegisterForm({ password: 'abc', confirmPassword: 'abc' });
    fireEvent.click(screen.getByRole('button', { name: /Buat Akun/i }));

    await waitFor(() => {
      expect(screen.getByText(/minimal 8 karakter/i)).toBeDefined();
    });
    expect(window.location.pathname).toBe('/register');
  });

  it('prevents duplicate signUp calls when user double-clicks or double-submits rapidly', async () => {
    let resolveSignUp!: (value: { error: string | null; requiresVerification: boolean }) => void;
    const signUpSpy = vi.fn(
      () =>
        new Promise<{ error: string | null; requiresVerification: boolean }>((resolve) => {
          resolveSignUp = resolve;
        })
    );

    const Harness: React.FC = () => {
      const auth = useAuth();
      return (
        <MemoryRouter initialEntries={['/register']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/dashboard" element={<div>Dashboard</div>} />
          </Routes>
          <span data-testid="auth-ready">{auth.isLoading ? 'loading' : 'ready'}</span>
        </MemoryRouter>
      );
    };

    // Mock AuthContext useAuth directly via module spy would affect all tests; use spy on prototype instead
    const authModule = await import('../src/features/auth/AuthContext');
    const origUseAuth = authModule.useAuth;
    vi.spyOn(authModule, 'useAuth').mockImplementation(() => ({
      ...origUseAuth(),
      signUp: signUpSpy,
    }));

    cleanup();
    render(
      <AuthProvider>
        <Harness />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Buat Akun/i })).toBeDefined();
    });

    fillRegisterForm({ email: 'double@example.com' });
    const form = screen.getByRole('button', { name: /Buat Akun/i }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(signUpSpy).toHaveBeenCalledTimes(1);

    resolveSignUp({
      error: 'Pengiriman email sedang mencapai batas. Silakan coba kembali beberapa saat lagi.',
      requiresVerification: false,
    });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'Pengiriman email sedang mencapai batas'
      );
    });
  });
});
