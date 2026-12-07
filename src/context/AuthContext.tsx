import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { normalizePhone, phoneToSyntheticEmail } from '../lib/format';
import {
  countOutbox,
  getFailedOutbox,
  discardFailedOutbox,
  readCache,
  resetFailedOutbox,
  writeCache,
} from '../lib/offlineDb';
import { isNetworkError, supabase } from '../lib/supabase';
import { flushOutbox } from '../lib/syncEngine';
import type { Farm, Profile } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  farm: Farm | null;
  loading: boolean;
  authError: string | null;
  isOnline: boolean;
  pendingSyncCount: number;
  /** Offline changes the server rejected; kept until retried or discarded. */
  failedSyncCount: number;
  /** Server's reason for the most recent rejected change, if any. */
  failedSyncReason: string | null;
  syncing: boolean;
  syncVersion: number;
  lastSyncNotice: string | null;
  signIn: (phone: string, password: string) => Promise<{ error: string | null }>;
  signUpOwner: (name: string, phone: string, password: string) => Promise<{ error: string | null; needsEmailConfirm?: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshPendingCount: () => Promise<void>;
  syncNow: () => Promise<void>;
  retryFailedSync: () => Promise<void>;
  discardFailedSync: () => Promise<void>;
  clearSyncNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [farm, setFarm] = useState<Farm | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [failedSyncCount, setFailedSyncCount] = useState<number>(0);
  const [failedSyncReason, setFailedSyncReason] = useState<string | null>(null);

  const loadFailedSummary = useCallback(async (uid: string) => {
    const failed = await getFailedOutbox(uid);
    const latest = failed.reduce<(typeof failed)[number] | null>(
      (acc, item) => (!acc || (item.failed?.at ?? '') > (acc.failed?.at ?? '') ? item : acc),
      null
    );
    return { count: failed.length, reason: latest?.failed?.message ?? null };
  }, []);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [lastSyncNotice, setLastSyncNotice] = useState<string | null>(null);
  const syncingRef = useRef(false);

  const loadProfileAndFarm = useCallback(async (userId: string) => {
    setAuthError(null);

    if (!navigator.onLine) {
      const cachedProfile = await readCache<Profile>(userId, 'profile');
      const cachedFarm = await readCache<Farm>(userId, 'farm');
      if (cachedProfile) {
        if (!cachedProfile.active) {
          setAuthError('Your account has been disabled. Contact your farm owner or admin.');
          setProfile(null);
          setFarm(null);
          return;
        }
        setProfile(cachedProfile);
        setFarm(cachedFarm);
        return;
      }
    }

    const { data: profData, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (profErr) {
      if (isNetworkError(profErr)) {
        const cachedProfile = await readCache<Profile>(userId, 'profile');
        const cachedFarm = await readCache<Farm>(userId, 'farm');
        if (cachedProfile) {
          setProfile(cachedProfile);
          setFarm(cachedFarm);
          return;
        }
      }
      setAuthError(profErr.message);
      setProfile(null);
      setFarm(null);
      return;
    }

    if (!profData) {
      setAuthError('Account profile not found. Please contact support.');
      setProfile(null);
      setFarm(null);
      return;
    }

    const loadedProfile = profData as Profile;
    if (!loadedProfile.active) {
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      setFarm(null);
      setAuthError('Your account is disabled. Contact your farm owner or system admin.');
      return;
    }

    setProfile(loadedProfile);
    await writeCache(userId, 'profile', loadedProfile);

    if (loadedProfile.farm_id) {
      const { data: farmData, error: farmErr } = await supabase
        .from('farms')
        .select('*')
        .eq('id', loadedProfile.farm_id)
        .maybeSingle();

      if (!farmErr && farmData) {
        setFarm(farmData as Farm);
        await writeCache(userId, 'farm', farmData as Farm);
      } else if (farmErr && isNetworkError(farmErr)) {
        const cachedFarm = await readCache<Farm>(userId, 'farm');
        setFarm(cachedFarm);
      }
    } else {
      setFarm(null);
      await writeCache(userId, 'farm', null);
    }
  }, []);

  const refreshPendingCount = useCallback(async () => {
    const uid = session?.user?.id;
    if (!uid) {
      setPendingSyncCount(0);
      setFailedSyncCount(0);
      return;
    }
    const [count, failed] = await Promise.all([countOutbox(uid), loadFailedSummary(uid)]);
    setPendingSyncCount(count);
    setFailedSyncCount(failed.count);
    setFailedSyncReason(failed.reason);
  }, [session?.user?.id, loadFailedSummary]);

  const syncNow = useCallback(async () => {
    const uid = session?.user?.id;
    if (!uid || !navigator.onLine || syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const res = await flushOutbox(uid);
      setPendingSyncCount(res.remainingCount);
      setFailedSyncCount(res.failedCount);
      if (res.failedCount > 0) {
        setFailedSyncReason((await loadFailedSummary(uid)).reason);
      }
      if (res.syncedCount > 0) {
        setSyncVersion((v) => v + 1);
        setLastSyncNotice(
          `Synced ${res.syncedCount} offline ${res.syncedCount === 1 ? 'update' : 'updates'}.`
        );
      } else if (res.lastError) {
        setLastSyncNotice(res.lastError);
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [session?.user?.id, loadFailedSummary]);

  const retryFailedSync = useCallback(async () => {
    const uid = session?.user?.id;
    if (!uid) return;
    await resetFailedOutbox(uid);
    setFailedSyncCount(0);
    setFailedSyncReason(null);
    setPendingSyncCount(await countOutbox(uid));
    setSyncVersion((v) => v + 1);
    await syncNow();
  }, [session?.user?.id, syncNow]);

  const discardFailedSync = useCallback(async () => {
    const uid = session?.user?.id;
    if (!uid) return;
    await discardFailedOutbox(uid);
    setFailedSyncCount(0);
    setFailedSyncReason(null);
    setLastSyncNotice(null);
    setSyncVersion((v) => v + 1);
  }, [session?.user?.id]);

  // Initial session hydration & auth listener
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const nextSession = data.session;
      setSession(nextSession);
      if (nextSession?.user) {
        await loadProfileAndFarm(nextSession.user.id);
        const [count, failed] = await Promise.all([
          countOutbox(nextSession.user.id),
          loadFailedSummary(nextSession.user.id),
        ]);
        if (mounted) {
          setPendingSyncCount(count);
          setFailedSyncCount(failed.count);
          setFailedSyncReason(failed.reason);
        }
      }
      if (mounted) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (nextSession?.user) {
        void loadProfileAndFarm(nextSession.user.id);
        void Promise.all([
          countOutbox(nextSession.user.id),
          loadFailedSummary(nextSession.user.id),
        ]).then(([c, f]) => {
          if (mounted) {
            setPendingSyncCount(c);
            setFailedSyncCount(f.count);
            setFailedSyncReason(f.reason);
          }
        });
      } else {
        setProfile(null);
        setFarm(null);
        setPendingSyncCount(0);
        setFailedSyncCount(0);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfileAndFarm, loadFailedSummary]);

  // Network online/offline listeners + auto-sync on startup & reconnect
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  useEffect(() => {
    if (session?.user && isOnline && pendingSyncCount > 0) {
      void syncNow();
    }
  }, [session?.user, isOnline, pendingSyncCount, syncNow]);

  const signIn = useCallback(
    async (rawPhone: string, password: string): Promise<{ error: string | null }> => {
      const email = phoneToSyntheticEmail(rawPhone);
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return { error: error.message === 'Invalid login credentials' ? 'Wrong phone number or password.' : error.message };
      }
      if (data.user) {
        await loadProfileAndFarm(data.user.id);
      }
      return { error: null };
    },
    [loadProfileAndFarm]
  );

  const signUpOwner = useCallback(
    async (
      name: string,
      rawPhone: string,
      password: string
    ): Promise<{ error: string | null; needsEmailConfirm?: boolean }> => {
      const phone = normalizePhone(rawPhone);
      const email = phoneToSyntheticEmail(phone);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name: name.trim(),
            phone,
          },
        },
      });
      if (error) {
        if (error.message.toLowerCase().includes('already registered')) {
          return { error: 'An account with this phone number already exists.' };
        }
        return { error: error.message };
      }
      if (!data.session) {
        return {
          error: null,
          needsEmailConfirm: true,
        };
      }
      if (data.user) {
        await loadProfileAndFarm(data.user.id);
      }
      return { error: null };
    },
    [loadProfileAndFarm]
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setFarm(null);
    setPendingSyncCount(0);
    setFailedSyncCount(0);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfileAndFarm(session.user.id);
    }
  }, [session?.user, loadProfileAndFarm]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        farm,
        loading,
        authError,
        isOnline,
        pendingSyncCount,
        failedSyncCount,
        failedSyncReason,
        syncing,
        syncVersion,
        lastSyncNotice,
        signIn,
        signUpOwner,
        signOut,
        refreshProfile,
        refreshPendingCount,
        syncNow,
        retryFailedSync,
        discardFailedSync,
        clearSyncNotice: () => setLastSyncNotice(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
