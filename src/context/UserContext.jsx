import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged, signOut as firebaseSignOut, deleteUser } from 'firebase/auth';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import { sendSecurityEmail } from '../utils/email';
import { normalizePortalRole } from '../types/contracts.ts';

const UserContext = createContext(null);

export function UserProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [activeRole, setActiveRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState(null);
  const [needsProfileCreation, setNeedsProfileCreation] = useState(false);
  const [roleRecoveryNeeded, setRoleRecoveryNeeded] = useState(false);
  const [toast, setToast] = useState(null);
  const [location, setLocation] = useState(null); // ALWAYS null until real GPS fix!
  const [locationStatus, setLocationStatus] = useState('idle'); // idle | requesting | granted | denied | error

  const showToast = useCallback((msg) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  /**
   * Explicit opt-in location request (called ONLY when user needs pickup/SOS/nearby).
   * Never defaults to Tumakuru centre as someone's real coordinates!
   */
  const requestLocation = useCallback(async () => {
    setLocationStatus('requesting');
    try {
      if (window.Capacitor?.isNativePlatform?.()) {
        const perm = await Geolocation.requestPermissions();
        if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
          setLocationStatus('denied');
          return null;
        }
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10_000 });
        const fix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          capturedAtMs: Date.now(),
          isRealFix: true,
        };
        setLocation(fix);
        setLocationStatus('granted');
        return fix;
      }
      if (!navigator.geolocation) {
        setLocationStatus('denied');
        return null;
      }
      return await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const fix = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracyMeters: pos.coords.accuracy,
              capturedAtMs: Date.now(),
              isRealFix: true,
            };
            setLocation(fix);
            setLocationStatus('granted');
            resolve(fix);
          },
          (err) => {
            setLocationStatus(err.code === 1 ? 'denied' : 'error');
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 },
        );
      });
    } catch {
      setLocationStatus('error');
      return null;
    }
  }, []);

  const loadProfileForUser = useCallback(async (fbUser) => {
    setLoading(true);
    setProfileError(null);
    setNeedsProfileCreation(false);
    setRoleRecoveryNeeded(false);

    try {
      const snap = await getDoc(doc(db, 'users', fbUser.uid));
      if (!snap.exists()) {
        // New user — send to onboarding. NEVER invent a fake TMR ID or ₹450 balance!
        setProfile(null);
        setActiveRole(null);
        setNeedsProfileCreation(true);
        return;
      }
      const data = snap.data() || {};
      const normalized = normalizePortalRole(data.role);
      setProfile({ ...data, uid: fbUser.uid, role: normalized || data.role || null });
      if (!normalized && data.profileComplete) {
        setActiveRole(null);
        setRoleRecoveryNeeded(true);
      } else {
        setActiveRole(normalized);
      }
    } catch (err) {
      // CRITICAL: Unavailable profile MUST be a retryable error — NEVER replace profile!
      setProfile(null);
      setActiveRole(null);
      setProfileError(err?.message || 'Unable to reach your profile right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        setProfileError('Startup timed out waiting for account readiness. Please retry.');
        setLoading(false);
      }
    }, 10_000);

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      settled = true;
      window.clearTimeout(timeoutId);
      if (fbUser) {
        setUser(fbUser);
        await loadProfileForUser(fbUser);
      } else {
        setUser(null);
        setProfile(null);
        setActiveRole(null);
        setProfileError(null);
        setNeedsProfileCreation(false);
        setRoleRecoveryNeeded(false);
        setLoading(false);
      }
    });

    return () => {
      window.clearTimeout(timeoutId);
      unsub();
    };
  }, [loadProfileForUser]);

  const retryProfileLoad = useCallback(async () => {
    if (auth.currentUser) {
      await loadProfileForUser(auth.currentUser);
    } else {
      window.location.reload();
    }
  }, [loadProfileForUser]);

  /**
   * Honest Firestore write: strips privileged server-owned fields, propagates failures,
   * and NEVER reports success if the write failed!
   */
  const updateProfile = useCallback(async (updates) => {
    if (!user) throw new Error('You must be signed in to save changes.');
    const safeUpdates = { ...updates };
    delete safeUpdates.platformReviewer;
    delete safeUpdates.approvedRoles;
    delete safeUpdates.canteenBalance;
    delete safeUpdates.companyVerified;
    delete safeUpdates.badgeId;
    delete safeUpdates.employeeId;
    delete safeUpdates.totalEarnings;
    delete safeUpdates.totalTrips;

    await setDoc(doc(db, 'users', user.uid), safeUpdates, { merge: true });
    setProfile((prev) => ({ ...(prev || {}), ...safeUpdates, uid: user.uid }));
    if (safeUpdates.role) {
      const normalized = normalizePortalRole(safeUpdates.role);
      if (normalized) {
        setActiveRole(normalized);
        setRoleRecoveryNeeded(false);
      }
    }
    if (safeUpdates.profileComplete) setNeedsProfileCreation(false);
    showToast('Changes saved');
  }, [user, showToast]);

  const switchRole = useCallback((nextRole) => {
    const normalized = normalizePortalRole(nextRole);
    if (!normalized) return false;
    const approved = Array.isArray(profile?.approvedRoles) && profile.approvedRoles.length > 0
      ? profile.approvedRoles.map(normalizePortalRole).filter(Boolean)
      : [normalizePortalRole(profile?.role)].filter(Boolean);
    if (!approved.includes(normalized)) {
      showToast('That role is not enabled on this account yet.');
      return false;
    }
    setActiveRole(normalized);
    return true;
  }, [profile, showToast]);

  const signOut = useCallback(async () => {
    try {
      await sendSecurityEmail('signout');
    } catch {
      // Best-effort security notice
    }
    // Sign out native Capacitor session too if present
    if (window.Capacitor?.isNativePlatform?.()) {
      try {
        await Capacitor.Plugins?.FirebaseAuthentication?.signOut?.();
      } catch {
        // continue web signOut
      }
    }
    await firebaseSignOut(auth);
    setUser(null);
    setProfile(null);
    setActiveRole(null);
    setLocation(null);
    setLocationStatus('idle');
    setNeedsProfileCreation(false);
    setRoleRecoveryNeeded(false);
    setProfileError(null);
  }, []);

  const deleteProfile = useCallback(async () => {
    if (!user) return { ok: false, error: 'Not signed in.' };
    try {
      await sendSecurityEmail('delete').catch(() => {});
      await deleteDoc(doc(db, 'users', user.uid)).catch(() => {});
      await deleteUser(user);
      setUser(null);
      setProfile(null);
      setActiveRole(null);
      showToast('Account deleted');
      return { ok: true };
    } catch (err) {
      if (err?.code === 'auth/requires-recent-login') {
        showToast('Please sign out and sign in again before deleting your account.');
      } else {
        showToast(`Could not delete account: ${err?.message || 'Unknown error'}`);
      }
      return { ok: false, error: err?.message || 'Delete failed' };
    }
  }, [user, showToast]);

  return (
    <UserContext.Provider
      value={{
        user,
        profile,
        activeRole,
        loading,
        profileError,
        needsProfileCreation,
        roleRecoveryNeeded,
        retryProfileLoad,
        updateProfile,
        switchRole,
        deleteProfile,
        signOut,
        toast,
        showToast,
        location,
        locationStatus,
        requestLocation,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error('useUser must be inside UserProvider');
  return ctx;
}
