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
  const [pendingLogin, setPendingLogin] = useState(null);

  const clearLocalSession = () => {
    localStorage.removeItem(TOKEN_KEY);
    activateBranchContext(null);
    setUser(null);
    setStaffUsers([]);
    setPendingLogin(null);
  };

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
      activateBranchContext(null);
      setStaffUsers([]);
      setPendingLogin(null);
    };
    window.addEventListener('crustos:unauthorized', clearSession);
    (async () => {
      try {
        if (localStorage.getItem(TOKEN_KEY)) {
          const token = localStorage.getItem(TOKEN_KEY);
          const result = await api.auth.me();
          if (active && ['owner', 'cashier'].includes(result.user?.role)) {
            const account = result.user;
            if (!account.operational_branch_id || !account.operational_branch_name) {
              clearLocalSession();
              setAuthError('This account has no active assigned branch. Contact an administrator before continuing.');
            } else {
              localStorage.removeItem(TOKEN_KEY);
              activateBranchContext(null);
              setPendingLogin({ account, token });
            }
          } else if (active) {
            activateBranchContext(result.user);
            setUser(result.user);
          }
        }
      } catch {
        if (active) clearLocalSession();
      } finally {
        if (active) setIsLoadingAuth(false);
      }
    })();
    return () => { active = false; window.removeEventListener('crustos:unauthorized', clearSession); };
  }, []);

  const login = async (username, password, expectedRole) => {
    try {
      const result = await api.auth.login(username, password);
      if (!result.user || result.user.role !== expectedRole) {
        const error = 'The selected role does not match this account. Choose the matching role and try again.';
        clearLocalSession();
        setAuthError(error);
        return { success: false, error };
      }
      if (['owner', 'cashier'].includes(expectedRole)) {
        if (!result.user.operational_branch_id || !result.user.operational_branch_name) {
          const error = 'This account has no active assigned branch. Contact an administrator before continuing.';
          clearLocalSession();
          setAuthError(error);
          return { success: false, error };
        }
        if (!result.token) {
          const error = 'Sign-in could not be completed. Please try again.';
          clearLocalSession();
          setAuthError(error);
          return { success: false, error };
        }
        localStorage.removeItem(TOKEN_KEY);
        activateBranchContext(null);
        setUser(null);
        setPendingLogin({ account: result.user, token: result.token });
        setAuthError(null);
        return { success: true, user: result.user, requiresBranchConfirmation: true };
      }
      setAuthError(null);
      return { success: true, user: result.user };
    } catch (error) {
      clearLocalSession();
      setAuthError(error.message);
      return { success: false, error: error.message };
    }
  };

  const completeLogin = async (expectedRole, expectedBranchId = null) => {
    const pendingToken = pendingLogin?.token || null;
    if (pendingLogin && pendingLogin.account?.role !== expectedRole) {
      const error = 'The authenticated account role changed. Sign in again using the matching role.';
      clearLocalSession();
      setAuthError(error);
      return { success: false, error };
    }
    if (pendingToken) localStorage.setItem(TOKEN_KEY, pendingToken);
    if (!localStorage.getItem(TOKEN_KEY)) {
      const error = 'Your sign-in session has expired. Please sign in again.';
      clearLocalSession();
      setAuthError(error);
      return { success: false, error };
    }

    try {
      const result = await api.auth.me();
      const account = result.user;
      if (!account || account.role !== expectedRole) {
        const error = 'The authenticated account role changed. Sign in again using the matching role.';
        clearLocalSession();
        setAuthError(error);
        return { success: false, error };
      }
      if (expectedBranchId && !account.operational_branch_id) {
        const error = 'This account has no active assigned branch. Contact an administrator before continuing.';
        clearLocalSession();
        setAuthError(error);
        return { success: false, error };
      }
      if (expectedBranchId && account.operational_branch_id !== expectedBranchId) {
        const error = 'The account branch changed during sign-in. Sign in again to confirm the current assigned branch.';
        clearLocalSession();
        setAuthError(error);
        return { success: false, error };
      }

      activateBranchContext(account);
      setUser(account);
      setStaffUsers([]);
      setPendingLogin(null);
      setAuthError(null);
      return { success: true, user: account };
    } catch (error) {
      if (pendingToken) localStorage.removeItem(TOKEN_KEY);
      setAuthError(error.message);
      return { success: false, error: error.message };
    }
  };

  const logout = async () => {
    setUser(null);
    activateBranchContext(null);
    setStaffUsers([]);
    setPendingLogin(null);
    setAuthError(null);
    try { await api.auth.logout(); } finally { setUser(null); setStaffUsers([]); }
  };

  const pendingBranchConfirmation = pendingLogin?.account ? {
    role: pendingLogin.account.role,
    branchId: pendingLogin.account.operational_branch_id,
    branchName: pendingLogin.account.operational_branch_name,
  } : null;

  return (
    <AuthContext.Provider value={{
      user, isAuthenticated: Boolean(user), isLoadingAuth, isLoadingPublicSettings: false,
      authError, pendingBranchConfirmation, appPublicSettings: null, authChecked: !isLoadingAuth, staffUsers,
      reloadStaffUsers, refreshUser, login, completeLogin, logout, clearAuthError: () => setAuthError(null), navigateToLogin: () => {}, checkUserAuth: async () => {}, checkAppState: async () => {},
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
