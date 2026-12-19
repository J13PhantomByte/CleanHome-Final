import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from '../src/App';

describe('CleanHome App Routing & Role Isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('renders public landing page brand and primary CTA in Indonesian', async () => {
    render(<App />);
    await waitFor(() => {
      const brandElements = screen.getAllByText('CleanHome');
      expect(brandElements.length).toBeGreaterThan(0);
    });

    const cta = screen.getByText('Pilih Layanan & Reservasi');
    expect(cta).toBeDefined();
  });

  it('renders hidden admin login at /admintersembunyi without any public admin signup option', async () => {
    window.history.pushState({}, '', '/admintersembunyi');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Portal Login Admin/i)).toBeDefined();
    });
    expect(screen.queryByText(/Daftar Admin/i)).toBeNull();
  });

  it('allows default admin / admin login and redirects to /admin', async () => {
    window.history.pushState({}, '', '/admintersembunyi');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText(/^Username Admin$/i)).toBeDefined();
    });

    const userInput = screen.getByLabelText(/^Username Admin$/i);
    const passInput = screen.getByLabelText(/^Kata Sandi$/i);
    const submitBtn = screen.getByRole('button', { name: /Masuk ke Dashboard Admin/i });

    fireEvent.change(userInput, { target: { value: 'admin' } });
    fireEvent.change(passInput, { target: { value: 'admin' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/admin');
    });
  });

  it('redirects /admin/login alias to /admintersembunyi', async () => {
    window.history.pushState({}, '', '/admin/login');
    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/admintersembunyi');
    });
  });

  it('redirects unauthenticated visitors away from /admin to /admintersembunyi', async () => {
    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/admintersembunyi');
    });
  });

  it('redirects unauthenticated visitors away from /dashboard to /login', async () => {
    window.history.pushState({}, '', '/dashboard');
    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/login');
    });
  });
});
