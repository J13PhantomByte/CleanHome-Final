import React, { useState } from 'react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { ConfirmDialog } from '../common/ConfirmDialog';
import {
  LayoutDashboard,
  ClipboardList,
  PlusCircle,
  CalendarCheck,
  User,
  LogOut,
  Menu,
  X,
  ExternalLink,
} from 'lucide-react';

export const DashboardLayout: React.FC = () => {
  const { user, profile, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const navItems = [
    { label: 'Ringkasan', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Daftar Layanan', href: '/dashboard/services', icon: ClipboardList },
    { label: 'Buat Pesanan', href: '/dashboard/book', icon: PlusCircle },
    { label: 'Pesanan Saya', href: '/dashboard/bookings', icon: CalendarCheck },
    { label: 'Profil Saya', href: '/dashboard/profile', icon: User },
  ];

  const handleLogout = async () => {
    setIsLoggingOut(true);
    await signOut();
    setConfirmLogoutOpen(false);
    setIsLoggingOut(false);
    navigate('/');
  };

  const displayName = profile?.full_name || user?.user_metadata?.full_name || 'Pelanggan';

  return (
    <div className="min-h-screen bg-[#F6F2E9] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-[#173C32] text-[#F6F2E9] shrink-0 select-none">
        <div className="h-20 px-6 flex items-center border-b border-white/10">
          <Link
            to="/"
            className="flex items-center gap-3 text-xl font-serif-luxury font-bold text-white focus-clean"
          >
            <img
              src="/assets/aistudio/logo_d6f115d4.png"
              alt="Logo CleanHome"
              width={36}
              height={36}
              className="w-9 h-9 object-contain brightness-110"
            />
            <span>CleanHome</span>
          </Link>
        </div>

        {/* User Profile Summary */}
        <div className="p-4 mx-3 my-4 rounded-xl bg-[#245746]/70 border border-white/10">
          <div className="flex items-center gap-3">
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={displayName}
                width={40}
                height={40}
                className="w-10 h-10 rounded-full object-cover border border-[#A6E3C6]/40 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#A6E3C6] text-[#173C32] flex items-center justify-center font-bold text-sm shrink-0">
                {displayName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate">{displayName}</p>
              <p className="text-xs text-[#A6E3C6] truncate">{user?.email}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 space-y-1" aria-label="Navigasi Dashboard Pelanggan">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.href;
            return (
              <Link
                key={item.href}
                to={item.href}
                className={`flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors focus-clean ${
                  isActive
                    ? 'bg-[#A6E3C6] text-[#173C32] font-semibold'
                    : 'text-[#F6F2E9]/85 hover:bg-[#245746] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-1.5">
          <Link
            to="/"
            className="flex items-center justify-between min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#A6E3C6] hover:text-white rounded-lg hover:bg-[#245746] focus-clean"
          >
            <span>Kembali ke Beranda</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => setConfirmLogoutOpen(true)}
            className="w-full flex items-center gap-2.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#F6F2E9] hover:bg-red-900/50 rounded-lg transition-colors focus-clean"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Keluar Akun</span>
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Top Header */}
      <header className="lg:hidden flex items-center justify-between h-16 px-4 sm:px-6 bg-[#173C32] text-white">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-lg font-serif-luxury font-bold text-white focus-clean"
        >
          <img
            src="/assets/aistudio/logo_d6f115d4.png"
            alt="Logo CleanHome"
            width={32}
            height={32}
            className="w-8 h-8 object-contain brightness-110"
          />
          <span>CleanHome</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-white hover:bg-[#245746] rounded-lg focus-clean"
          aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'}
        >
          {mobileMenuOpen ? (
            <X className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Menu className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Mobile & Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#173C32] text-white border-t border-white/10 p-4 sm:p-6 space-y-3">
          <div className="pb-3 border-b border-white/10">
            <p className="font-semibold text-sm text-white">{displayName}</p>
            <p className="text-xs text-[#A6E3C6]">{user?.email}</p>
          </div>
          <nav className="space-y-1" aria-label="Menu mobile pelanggan">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.href;
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-medium ${
                    isActive ? 'bg-[#A6E3C6] text-[#173C32] font-semibold' : 'text-[#F6F2E9]/90 hover:bg-[#245746]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="pt-3 border-t border-white/10 flex items-center justify-between">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="text-xs font-medium text-[#A6E3C6] py-2"
            >
              Kembali ke Beranda
            </Link>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setConfirmLogoutOpen(true);
              }}
              className="text-xs font-semibold text-white bg-red-800/70 px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
        <Outlet />
      </main>

      <ConfirmDialog
        isOpen={confirmLogoutOpen}
        title="Keluar dari Akun?"
        description="Sesi Anda di perangkat ini akan diakhiri. Anda dapat masuk kembali kapan saja."
        confirmLabel="Ya, Keluar"
        variant="danger"
        isProcessing={isLoggingOut}
        onConfirm={handleLogout}
        onCancel={() => setConfirmLogoutOpen(false)}
      />
    </div>
  );
};
