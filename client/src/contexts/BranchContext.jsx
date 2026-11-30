/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import auth from '../services/auth';
import useAuth from '../hooks/useAuth';

const BranchContext = createContext(null);

// Admin always starts on "All Branches". A branch they pick is remembered only for the
// current browser session (sessionStorage), so the next login opens on All Branches again.
// Other roles keep their selection in localStorage and default to their own branch.
const ADMIN_BRANCH_KEY = 'sargaAdminSelectedBranchId';
const STAFF_BRANCH_KEY = 'sargaSelectedBranchId';
const isAdminUser = (u) => u?.role === 'Admin';
const readStored = (storage, key) => {
  try {
    const v = storage.getItem(key) || '';
    return /^\d+$/.test(v) ? v : '';
  } catch {
    return '';
  }
};

export const useBranches = () => {
  const ctx = useContext(BranchContext);
  if (!ctx) throw new Error('useBranches must be used within BranchProvider');
  return ctx;
};

export const BranchProvider = ({ children }) => {
  const { user, updateUser } = useAuth();
  const [branches, setBranches] = useState([]);
  const [assignedBranches, setAssignedBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedBranchId, setSelectedBranchId] = useState(() => {
    const currentUser = auth.getUser();
    if (isAdminUser(currentUser)) return readStored(sessionStorage, ADMIN_BRANCH_KEY);
    const stored = readStored(localStorage, STAFF_BRANCH_KEY);
    if (stored) return stored;
    return currentUser?.branch_id ? String(currentUser.branch_id) : '';
  });

  // Sync selection when the logged-in user changes
  useEffect(() => {
    if (!user) return;
    if (isAdminUser(user)) {
      setSelectedBranchId(readStored(sessionStorage, ADMIN_BRANCH_KEY));
      return;
    }
    if (user.branch_id && !readStored(localStorage, STAFF_BRANCH_KEY)) {
      setSelectedBranchId(String(user.branch_id));
    }
  }, [user?.id, user?.role, user?.branch_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectBranch = useCallback(async (id) => {
    const safe = (!id || /^\d+$/.test(String(id))) ? String(id || '') : '';
    setSelectedBranchId(safe);
    try {
      const storage = isAdminUser(auth.getUser()) ? sessionStorage : localStorage;
      const key = storage === sessionStorage ? ADMIN_BRANCH_KEY : STAFF_BRANCH_KEY;
      if (safe) {
        storage.setItem(key, safe);
      } else {
        storage.removeItem(key);
      }
    } catch (e) {
      console.error('Failed to save selected branch:', e);
    }

    // Call backend switch-branch endpoint if logged in, role is not Admin, and target branch is different
    const currentUser = auth.getUser();
    if (currentUser && currentUser.role !== 'Admin' && safe && String(currentUser.branch_id) !== String(safe)) {
      try {
        const response = await api.post('/auth/switch-branch', { branch_id: Number(safe) });
        if (response.data?.token) {
          auth.setAccessToken(response.data.token, response.data.user);
          if (updateUser) {
            updateUser(response.data.user);
          }
        }
      } catch (err) {
        console.error('Failed to switch active branch on backend:', err);
      }
    }
  }, [updateUser]);

  const fetchBranches = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/branches');
      setBranches(res.data?.data || res.data || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load branches');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch branches the current user is assigned to
  const fetchAssignedBranches = useCallback(async () => {
    const user = auth.getUser();
    if (!user) return;
    try {
      if (user.role === 'Admin') {
        // Admin sees all branches
        const res = await api.get('/branches');
        setAssignedBranches(res.data?.data || res.data || []);
        return;
      }
      const res = await api.get('/staff/my-branches');
      const data = res.data || [];
      // Map to full branch objects
      if (data.length > 0) {
        const fullRes = await api.get('/branches');
        const allBranches = fullRes.data?.data || fullRes.data || [];
        const assigned = data.map(a => {
          const branch = allBranches.find(b => b.id === a.branch_id || String(b.id) === String(a.branch_id));
          return branch || { id: a.branch_id, name: a.branch_name, short_name: '' };
        });
        setAssignedBranches(assigned);
      } else {
        setAssignedBranches([]);
      }
    } catch {
      // Fallback to all branches
      try {
        const res = await api.get('/branches');
        setAssignedBranches(res.data?.data || res.data || []);
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (!auth.isAuthenticated()) {
      setLoading(false);
      return;
    }
    fetchBranches();
    fetchAssignedBranches();
  }, [fetchBranches, fetchAssignedBranches]);

  const getBranchName = useCallback((id) => {
    if (!id) return '';
    const branch = branches.find(b => b.id === id || b.id === Number(id));
    return branch?.name || branch?.short_name || '';
  }, [branches]);

  const getUserBranch = useCallback((user) => {
    if (!user?.branch_id) return null;
    return branches.find(b => b.id === user.branch_id || b.id === Number(user.branch_id)) || null;
  }, [branches]);

  const isFrontOffice = auth.normalizeRole(user?.role) === 'Front Office';
  const assignedBranchName = getBranchName(user?.branch_id);

  // Determine which branches to show in the switcher
  const visibleBranches = useCallback(() => {
    if (!user) return branches;
    if (user.role === 'Admin') return branches;
    if (assignedBranches.length > 0) return assignedBranches;
    return branches;
  }, [branches, assignedBranches, user]);

  const contextValue = React.useMemo(() => ({
    branches,
    assignedBranches,
    loading,
    error,
    refetch: fetchBranches,
    refetchAssigned: fetchAssignedBranches,
    getBranchName,
    getUserBranch,
    selectedBranchId,
    selectBranch,
    isFrontOffice,
    assignedBranchName,
    visibleBranches: visibleBranches()
  }), [
    branches,
    assignedBranches,
    loading,
    error,
    fetchBranches,
    fetchAssignedBranches,
    getBranchName,
    getUserBranch,
    selectedBranchId,
    selectBranch,
    isFrontOffice,
    assignedBranchName,
    visibleBranches
  ]);

  return (
    <BranchContext.Provider value={contextValue}>
      {children}
    </BranchContext.Provider>
  );
};

export default BranchContext;
