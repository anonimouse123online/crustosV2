import React, { createContext, useState, useContext, useEffect } from 'react';
import { base44 } from '@/api/base44Client';

const AuthContext = createContext();

const ADMIN_CREDENTIALS = {
  username: 'rodney',
  password: 'lodi',
  role: 'admin',
  full_name: 'Rodney',
  email: 'rodney@panaderia.local',
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('panaderia_auth');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.username === ADMIN_CREDENTIALS.username) {
          setUser(parsed);
          setIsAuthenticated(true);
        }
      }
    } catch (e) {
      // ignore
    }
    setIsLoadingAuth(false);
    setAuthChecked(true);
  }, []);

  const login = (username, password) => {
    if (
      username === ADMIN_CREDENTIALS.username &&
      password === ADMIN_CREDENTIALS.password
    ) {
      const session = {
        username: ADMIN_CREDENTIALS.username,
        role: ADMIN_CREDENTIALS.role,
        full_name: ADMIN_CREDENTIALS.full_name,
        email: ADMIN_CREDENTIALS.email,
        login_time: new Date().toISOString(),
      };
      localStorage.setItem('panaderia_auth', JSON.stringify(session));
      setUser(session);
      setIsAuthenticated(true);
      setAuthError(null);
      return { success: true };
    }
    return { success: false, error: 'Invalid username or password' };
  };

  const logout = () => {
    localStorage.removeItem('panaderia_auth');
    setUser(null);
    setIsAuthenticated(false);
  };

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated,
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      authChecked,
      login,
      logout,
      navigateToLogin: () => {},
      checkUserAuth: () => {},
      checkAppState: () => {},
    }}>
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