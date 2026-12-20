import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { api } from '@/api/client';
import { activateBranchContext } from '@/lib/branch-context';

export const AuthContext = createContext(null);
const TOKEN_KEY = 'crustos_access_token';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [staffUsers, setStaffUsers] = useState([]);

  const reloadStaffUsers = useCallback(async () => {
    const users = await api.entities.StaffUser.list('-created_date', 500);
    setStaffUsers(users || []);
    return users || [];
  }, []);

  const refreshUser = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) return null;
    const result = await api.auth.me();
    activateBranchContext(result.user);
    setUser(result.user);
    return result.user;
  }, []);

  useEffect(() => {
    let active = true;
    const clearSession = () => {
      if (!active) return;
      setUser(null);
      setStaffUsers([]);
    };
    window.addEventListener('crustos:unauthorized', clearSession);
    (async () => {
      try {
        if (localStorage.getItem(TOKEN_KEY)) {
          const result = await api.auth.me();
          if (active) { activateBranchContext(result.user); setUser(result.user); }
        }
      } catch {
        localStorage.removeItem(TOKEN_KEY);
      } finally {
        if (active) setIsLoadingAuth(false);
      }
    })();
    return () => { active = false; window.removeEventListener('crustos:unauthorized', clearSession); };
  }, []);

  const login = async (username, password) => {
    try {
      const result = await api.auth.login(username, password);
      activateBranchContext(result.user); setUser(result.user);
      setAuthError(null);
      return { success: true };
    } catch (error) {
      setAuthError(error.message);
      return { success: false, error: error.message };
    }
  };

  const logout = async () => {
    setUser(null);
    activateBranchContext(null);
    setStaffUsers([]);
    try { await api.auth.logout(); } finally { setUser(null); setStaffUsers([]); }
  };

  return (
    <AuthContext.Provider value={{
      user, isAuthenticated: Boolean(user), isLoadingAuth, isLoadingPublicSettings: false,
      authError, appPublicSettings: null, authChecked: !isLoadingAuth, staffUsers,
      reloadStaffUsers, refreshUser, login, logout, navigateToLogin: () => {}, checkUserAuth: async () => {}, checkAppState: async () => {},
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
