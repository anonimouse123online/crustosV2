import { useSyncExternalStore } from 'react';

let accountKey = null;
const listeners = new Set();
const storageKey = account => `crustos_branch_context:${account}`;
const emit = () => listeners.forEach(listener => listener());

export function activateBranchContext(user) {
  accountKey = user?.id || user?.sub || null;
  emit();
}
export function getBranchContext() {
  return accountKey ? localStorage.getItem(storageKey(accountKey)) || '' : '';
}
export function setBranchContext(branchId) {
  if (!accountKey) return;
  if (branchId) localStorage.setItem(storageKey(accountKey), branchId);
  else localStorage.removeItem(storageKey(accountKey));
  emit();
}
export function subscribeBranchContext(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useBranchContext() {
  return useSyncExternalStore(subscribeBranchContext, getBranchContext, () => '');
}
