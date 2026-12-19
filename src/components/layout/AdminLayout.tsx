import React, { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { subscribeToCleanHomeRealtime } from '../../services/cleanhomeApi';
import { ConfirmDialog } from '../common/ConfirmDialog';
import {
  LayoutDashboard,
  ClipboardList,
  Users,
  Briefcase,
  CreditCard,
  MapPin,
  BarChart3,
  Settings,
  ShieldCheck,
  LogOut,
  Menu,
  X,
} from 'lucide-react';

interface NavItem {
  name: string;
  href: string;
  icon: React.FC<{ className?: string }>;
  exact?: boolean;
}

const ADMIN_NAV_ITEMS: NavItem[] = [
  { name: 'Ringkasan', href: '/admin', icon: LayoutDashboard, exact: true },
  { name: 'Pesanan', href: '/admin/bookings', icon: ClipboardList },
  { name: 'Pelanggan', href: '/admin/customers', icon: Users },
  { name: 'Layanan', href: '/admin/services', icon: Briefcase },
  { name: 'Pembayaran', href: '/admin/payments', icon: CreditCard },
  { name: 'Lokasi & Jadwal', href: '/admin/schedule', icon: MapPin },
  { name: 'Laporan Penjualan', href: '/admin/reports', icon: BarChart3 },
  { name: 'Pengaturan', href: '/admin/settings', icon: Settings },
  { name: 'Akun Admin', href: '/admin/account', icon: ShieldCheck },
];

export const AdminLayout: React.FC = () => {
  const { profile, signOut } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Close mobile drawer with Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  // Realtime notification for incoming bookings & payment proofs
  useEffect(() => {
    const unsubscribe = subscribeToCleanHomeRealtime({
      channelKey: 'admin-shell-alerts',
      onSync: (reason) => {
        if (reason === 'booking_created') {
          showToast({
            type: 'info',
            title: 'Pesanan baru masuk',
            description: 'Tinjau pesanan terbaru pada menu Pesanan untuk menyetujui jadwal.',
          });
        } else if (reason === 'payment_submitted') {
          showToast({
            type: 'info',
            title: 'Bukti pembayaran baru diunggah',
            description: 'Periksa menu Pembayaran untuk memverifikasi nominal transfer.',
          });
        }
      },
    });
    return unsubscribe;
  }, [showToast]);

  const isActive = (item: NavItem) => {
    if (item.exact) return location.pathname === item.href;
    return location.pathname === item.href || location.pathname.startsWith(`${item.href}/`);
  };

  const handleConfirmLogout = async () => {
    setLogoutOpen(false);
    await signOut();
    navigate('/admintersembunyi', { replace: true });
  };

  const activeNav = ADMIN_NAV_ITEMS.find((item) => isActive(item)) || ADMIN_NAV_ITEMS[0];

  const renderNavLinks = () => (
    <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Navigasi Admin">
      {ADMIN_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            to={item.href}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors focus-clean ${
              active
                ? 'bg-[#A6E3C6] text-[#173C32] font-semibold'
                : 'text-[#F6F2E9]/85 hover:bg-[#245746] hover:text-white'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.name}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F6F2E9] text-[#173C32] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#173C32] text-[#F6F2E9] border-r border-[#173C32]/15 z-30">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10 shrink-0">
          <img
            src="/assets/aistudio/logo_d6f115d4.png"
            alt="Logo CleanHome"
            className="w-9 h-9 rounded-lg object-contain bg-white p-1 shrink-0"
          />
          <div className="min-w-0">
            <div className="font-serif-luxury text-base font-bold text-white leading-tight truncate">
              CleanHome
            </div>
            <div className="text-[11px] font-medium text-[#A6E3C6] truncate">
              Panel Operasional Admin
            </div>
          </div>
        </div>

        {renderNavLinks()}

        <div className="p-4 border-t border-white/10 space-y-3 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-[#245746]/70">
            <p className="text-xs font-semibold text-white truncate">
              {profile?.full_name || 'Pengelola CleanHome'}
            </p>
            <p className="text-[11px] text-[#A6E3C6] truncate">
              @{profile?.username || 'admin'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLogoutOpen(true)}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#F6F2E9] bg-white/10 hover:bg-[#B42318] transition-colors focus-clean"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Keluar dari Admin</span>
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu Navigasi Admin"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <div className="w-72 max-w-[85vw] bg-[#173C32] text-[#F6F2E9] h-full flex flex-col shadow-2xl">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/aistudio/logo_d6f115d4.png"
                  alt="Logo CleanHome"
                  className="w-8 h-8 rounded-lg object-contain bg-white p-1 shrink-0"
                />
                <span className="font-serif-luxury text-base font-bold text-white truncate">
                  Admin CleanHome
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Tutup menu navigasi"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#F6F2E9] hover:bg-white/10 focus-clean"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {renderNavLinks()}

            <div className="p-4 border-t border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setLogoutOpen(true);
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-white bg-white/10 hover:bg-[#B42318] transition-colors focus-clean"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Keluar dari Admin</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-[#173C32]/10 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu admin"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#173C32] hover:bg-[#F6F2E9] focus-clean"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-serif-luxury text-lg sm:text-xl font-bold text-[#173C32] truncate">
                {activeNav.name}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/"
              className="hidden sm:inline-flex items-center min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold text-[#173C32] bg-[#F6F2E9] hover:bg-[#A6E3C6]/45 border border-[#173C32]/10 transition-colors focus-clean"
            >
              Lihat Beranda Publik
            </Link>
            <button
              type="button"
              onClick={() => setLogoutOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#173C32] hover:bg-red-50 hover:text-[#B42318] focus-clean"
              aria-label="Keluar dari Admin"
            >
              <LogOut className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <ConfirmDialog
        isOpen={logoutOpen}
        title="Keluar dari Panel Admin?"
        description="Sesi pengelola Anda akan diakhiri. Anda perlu masuk kembali melalui halaman login admin untuk mengelola pesanan."
        confirmLabel="Ya, Keluar"
        cancelLabel="Batal"
        variant="danger"
        onConfirm={handleConfirmLogout}
        onCancel={() => setLogoutOpen(false)}
      />
    </div>
  );
};
