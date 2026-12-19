import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { Menu, X, ArrowRight, UserCircle } from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, profile, isAdmin } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();

  const dashboardHref = isAdmin ? '/admin' : '/dashboard';
  const dashboardLabel = isAdmin
    ? 'Panel Admin'
    : profile?.full_name?.split(' ')[0] || 'Dashboard';

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleAnchorClick = (anchorId: string) => {
    const el = document.getElementById(anchorId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate(`/#${anchorId}`);
    }
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-50 bg-[#F6F2E9]/95 backdrop-blur-md border-b border-[#173C32]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20 gap-6">
          {/* Brand Wordmark */}
          <Link
            to="/"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-3 text-2xl font-serif-luxury font-bold tracking-tight text-[#173C32] whitespace-nowrap shrink-0 focus-clean"
          >
            <img
              src="/assets/aistudio/logo_d6f115d4.png"
              alt="CleanHome Logo"
              className="w-10 h-10 object-contain"
            />
            <span>CleanHome</span>
          </Link>

          {/* Desktop Navigation Links */}
          <nav
            className="hidden lg:flex items-center gap-6 xl:gap-8 text-sm font-medium text-[#173C32]"
            aria-label="Navigasi Utama"
          >
            <Link
              to="/"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="hover:text-[#245746] transition-colors whitespace-nowrap shrink-0 focus-clean"
            >
              Beranda
            </Link>
            <button
              type="button"
              onClick={() => handleAnchorClick('layanan')}
              className="hover:text-[#245746] transition-colors whitespace-nowrap shrink-0 focus-clean"
            >
              Layanan & Tarif
            </button>
            <button
              type="button"
              onClick={() => handleAnchorClick('cara-kerja')}
              className="hover:text-[#245746] transition-colors whitespace-nowrap shrink-0 focus-clean"
            >
              Cara Pemesanan
            </button>
            <button
              type="button"
              onClick={() => handleAnchorClick('tentang')}
              className="hover:text-[#245746] transition-colors whitespace-nowrap shrink-0 focus-clean"
            >
              Tentang Kami
            </button>
            <button
              type="button"
              onClick={() => handleAnchorClick('kontak')}
              className="hover:text-[#245746] transition-colors whitespace-nowrap shrink-0 focus-clean"
            >
              Bantuan
            </button>
          </nav>

          {/* Desktop Primary Action */}
          <div className="hidden lg:flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => navigate(dashboardHref)}
                className="min-h-[44px] flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean whitespace-nowrap shrink-0"
              >
                <UserCircle className="w-4 h-4 text-[#A6E3C6]" aria-hidden="true" />
                <span>{dashboardLabel}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <Link
                  to="/login"
                  className="min-h-[44px] inline-flex items-center px-4 py-2 text-sm font-semibold text-[#173C32] hover:text-[#245746] transition-colors focus-clean whitespace-nowrap shrink-0"
                >
                  Masuk Akun
                </Link>
                <Link
                  to="/register"
                  className="min-h-[44px] inline-flex items-center px-5 py-2.5 text-sm font-semibold text-white bg-[#173C32] hover:bg-[#245746] rounded-xl transition-colors focus-clean whitespace-nowrap shrink-0"
                >
                  Daftar Sekarang
                </Link>
              </div>
            )}
          </div>

          {/* Mobile & Tablet Header Right */}
          <div className="flex lg:hidden items-center gap-2 sm:gap-3">
            {!user ? (
              <Link
                to="/login"
                className="min-h-[44px] inline-flex items-center px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#173C32] bg-white border border-[#173C32]/20 rounded-xl hover:bg-[#F6F2E9] transition-colors focus-clean"
              >
                Masuk
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => navigate(dashboardHref)}
                className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#173C32] rounded-xl focus-clean"
              >
                {isAdmin ? 'Admin' : 'Dashboard'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#173C32] hover:bg-[#A6E3C6]/35 focus-clean"
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-b border-[#173C32]/10 bg-[#F6F2E9] px-4 sm:px-6 pt-3 pb-6 space-y-3">
          <nav className="flex flex-col space-y-1 text-base font-medium text-[#173C32]">
            <Link
              to="/"
              onClick={() => {
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl hover:bg-white transition-colors"
            >
              Beranda
            </Link>
            <button
              type="button"
              onClick={() => handleAnchorClick('layanan')}
              className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl hover:bg-white text-left transition-colors"
            >
              Layanan & Tarif
            </button>
            <button
              type="button"
              onClick={() => handleAnchorClick('cara-kerja')}
              className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl hover:bg-white text-left transition-colors"
            >
              Cara Pemesanan
            </button>
            <button
              type="button"
              onClick={() => handleAnchorClick('tentang')}
              className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl hover:bg-white text-left transition-colors"
            >
              Tentang Kami
            </button>
            <button
              type="button"
              onClick={() => handleAnchorClick('kontak')}
              className="min-h-[44px] flex items-center px-3.5 py-2.5 rounded-xl hover:bg-white text-left transition-colors"
            >
              Bantuan
            </button>
          </nav>

          <div className="pt-4 border-t border-[#173C32]/10 flex flex-col gap-2.5">
            {user ? (
              <Link
                to={dashboardHref}
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[48px] w-full flex items-center justify-center py-3 text-sm font-semibold text-white bg-[#173C32] rounded-xl"
              >
                {isAdmin ? 'Buka Panel Admin' : 'Masuk ke Dashboard'}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[46px] w-full flex items-center justify-center py-2.5 text-sm font-semibold text-[#173C32] border border-[#173C32]/20 rounded-xl bg-white"
                >
                  Masuk Akun
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[46px] w-full flex items-center justify-center py-2.5 text-sm font-semibold text-white bg-[#173C32] rounded-xl"
                >
                  Daftar Sekarang
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
