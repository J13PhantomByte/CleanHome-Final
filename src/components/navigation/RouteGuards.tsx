import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';

const SessionLoadingScreen: React.FC<{ label?: string }> = ({
  label = 'Memverifikasi sesi akun CleanHome...',
}) => (
  <div className="min-h-screen flex items-center justify-center bg-[#F6F2E9]">
    <div className="flex flex-col items-center gap-3">
      <div className="w-9 h-9 border-3 border-[#173C32]/20 border-t-[#173C32] rounded-full animate-spin" />
      <p className="text-sm font-medium text-[#56665E]">{label}</p>
    </div>
  </div>
);

/**
 * Customer-only authenticated route guard.
 * Unauthenticated -> /login; Admin -> /admin
 */
export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAdmin, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <SessionLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  return <>{children}</>;
};

/**
 * Admin-only authenticated route guard.
 * Unauthenticated -> /admintersembunyi; Customer -> /dashboard (strictly blocked!)
 */
export const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAdmin, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <SessionLoadingScreen label="Memverifikasi otorisasi Admin..." />;
  }

  if (!user) {
    return <Navigate to="/admintersembunyi" state={{ from: location }} replace />;
  }

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

/**
 * Public-only auth routes (/login, /register, /forgot-password).
 * Redirects authenticated users straight to their respective role dashboard.
 */
export const PublicOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAdmin, isLoading } = useAuth();

  if (isLoading) {
    return <SessionLoadingScreen />;
  }

  if (user) {
    return <Navigate to={isAdmin ? '/admin' : '/dashboard'} replace />;
  }

  return <>{children}</>;
};
