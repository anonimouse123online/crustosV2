import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { hashPassword } from '@/lib/settings';

const AuthContext = createContext();

// Permanent master admin — guarantees you can never be locked out of the system
const MASTER_ADMIN = {
  username: 'rodney',
  password: 'lodi',
  role: 'admin',
  full_name: 'Rodney',
  email: 'rodney@panaderia.local',
};

const makeSession = (u) => ({
  username: u.username,
  role: u.role || 'cashier',
  full_name: u.full_name,
  email: u.email,
  branch_id: u.branch_id || '',
  branch_name: u.branch_name || '',
  login_time: new Date().toISOString(),
});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null);
  const [staffUsers, setStaffUsers] = useState([]);

  const reloadStaffUsers = useCallback(async () => {
    try {
      let users = (await base44.entities.StaffUser.list('-created_date', 500)) || [];
      // First run — register the built-in administrator as a real, editable account
      if (users.length === 0) {
        const created = await base44.entities.StaffUser.create({
          full_name: MASTER_ADMIN.full_name,
          username: MASTER_ADMIN.username,
          password: await hashPassword(MASTER_ADMIN.password),
          email: MASTER_ADMIN.email,
          role: MASTER_ADMIN.role,
          status: 'active',
        });
        users = created ? [created] : [];
      }
      setStaffUsers(users);
      return users;
    } catch (e) {
      setStaffUsers([]);
      return [];
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const stored = localStorage.getItem('panaderia_auth');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && parsed.username) {
            setUser(parsed);
            setIsAuthenticated(true);
          }
        }
      } catch (e) {
        // ignore corrupted session
      }
      await reloadStaffUsers();
      setIsLoadingAuth(false);
      setAuthChecked(true);
    })();
  }, [reloadStaffUsers]);

  const login = async (username, password) => {
    const hashed = await hashPassword(password);
    const users = await reloadStaffUsers();
    let match = users.find(u =>
      u.username === username &&
      u.password === hashed &&
      (u.status || 'active') === 'active'
    );

    // Recovery path: only while no staff accounts exist at all
    if (!match && users.length === 0 && username === MASTER_ADMIN.username && password === MASTER_ADMIN.password) {
      match = MASTER_ADMIN;
    }

    if (match) {
      const session = makeSession(match);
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
      staffUsers,
      reloadStaffUsers,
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