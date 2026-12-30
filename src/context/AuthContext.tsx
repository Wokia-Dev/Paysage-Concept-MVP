import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { clearAllLocalData, db } from '../lib/db';
import { syncEngine } from '../lib/sync';
import { pullRemoteChat } from '../lib/chatService';
import { pullAllChantierDocuments } from '../lib/chantierDocumentsService';
import type { Profile, UserRole } from '../types/database';
import { AuthContext } from './auth-context-base';

const DEMO_ENABLED = import.meta.env.VITE_ENABLE_DEMO === 'true';
const LOCAL_STORAGE_ACTIVE_PROFILE_KEY = 'paysage_active_profile_id';
const LOCAL_STORAGE_IS_DEMO_KEY = 'paysage_is_demo';

function readStoredFlag(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStoredFlag(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

function removeStoredFlag(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

function isDefinitiveAuthOrProfileError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { status?: unknown; code?: unknown; message?: unknown };
  if (errObj.status === 401 || errObj.status === 403) return true;
  if (errObj.code === 'PGRST301' || errObj.code === '42501') return true;
  if (
    typeof errObj.message === 'string' &&
    /jwt expired|invalid jwt|permission denied/i.test(errObj.message)
  ) {
    return true;
  }
  return false;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const isDemoRef = useRef(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const updateIsDemo = useCallback((next: boolean) => {
    isDemoRef.current = next;
    setIsDemo(next);
  }, []);

  const clearSessionAndLocalData = useCallback(async () => {
    await clearAllLocalData();
    removeStoredFlag(LOCAL_STORAGE_ACTIVE_PROFILE_KEY);
    removeStoredFlag(LOCAL_STORAGE_IS_DEMO_KEY);
    updateIsDemo(false);
    setProfile(null);
  }, [updateIsDemo]);

  // Écouteur réseau En ligne / Hors ligne + déclenchement synchro applicative
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (!isDemoRef.current && readStoredFlag(LOCAL_STORAGE_ACTIVE_PROFILE_KEY)) {
        void syncEngine.triggerSync();
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Abonnement aux changements d'état Auth (expirations, révocations, déconnexion inter-onglets)
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        if (!isDemoRef.current) {
          void clearSessionAndLocalData();
        }
        return;
      }

      if (event === 'USER_UPDATED' && session?.user && !isDemoRef.current) {
        void (async () => {
          const { data: remoteProfile, error: profileErr } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .maybeSingle();

          if (profileErr) {
            if (isDefinitiveAuthOrProfileError(profileErr)) {
              await supabase.auth.signOut().catch(() => {});
              await clearSessionAndLocalData();
            }
            return;
          }

          if (!remoteProfile || remoteProfile.is_active === false) {
            await supabase.auth.signOut().catch(() => {});
            await clearSessionAndLocalData();
            return;
          }

          await db.profiles.put(remoteProfile);
          writeStoredFlag(LOCAL_STORAGE_ACTIVE_PROFILE_KEY, remoteProfile.id);
          setProfile(remoteProfile);
        })();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [clearSessionAndLocalData]);

  // Initialisation de la session et du profil
  useEffect(() => {
    async function initAuth() {
      try {
        const storedDemo = readStoredFlag(LOCAL_STORAGE_IS_DEMO_KEY) === 'true';
        const wasDemo = DEMO_ENABLED && storedDemo;

        if (!DEMO_ENABLED && storedDemo) {
          removeStoredFlag(LOCAL_STORAGE_IS_DEMO_KEY);
        }

        updateIsDemo(wasDemo);

        // Le jeu de données démo n'est injecté qu'en mode Démo explicite (build dev uniquement)
        if (DEMO_ENABLED && wasDemo) {
          const { ensureSeedData } = await import('../lib/demoSeed');
          await ensureSeedData();
        }

        // 1. Restaurer immédiatement le profil local (mode offline-first instantané)
        const savedProfileId = readStoredFlag(LOCAL_STORAGE_ACTIVE_PROFILE_KEY);
        if (savedProfileId) {
          const cached = await db.profiles.get(savedProfileId);
          if (cached && cached.is_active !== false) {
            setProfile(cached);
          } else if (cached && cached.is_active === false) {
            await clearSessionAndLocalData();
          }
        }

        // 2. Si en ligne, vérifier et synchroniser avec la session active
        if (navigator.onLine) {
          const {
            data: { session },
          } = await supabase.auth.getSession();

          if (session?.user) {
            updateIsDemo(false);
            removeStoredFlag(LOCAL_STORAGE_IS_DEMO_KEY);

            const { data: remoteProfile, error: profileErr } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .maybeSingle();

            if (profileErr) {
              // Ne jamais purger les données hors-ligne sur une erreur réseau/5xx transitoire.
              if (isDefinitiveAuthOrProfileError(profileErr)) {
                await supabase.auth.signOut().catch(() => {});
                await clearSessionAndLocalData();
              }
              return;
            }

            if (!remoteProfile || remoteProfile.is_active === false) {
              await supabase.auth.signOut().catch(() => {});
              await clearSessionAndLocalData();
              return;
            }

            await db.profiles.put(remoteProfile);
            writeStoredFlag(LOCAL_STORAGE_ACTIVE_PROFILE_KEY, remoteProfile.id);
            setProfile(remoteProfile);

            // Une seule passe coordonnée : pullRemoteData, push pending, chat & documents
            await syncEngine.triggerSync();
          } else if (!wasDemo) {
            // Session distante absente/expirée en ligne : invalider le cache local périmé
            await clearSessionAndLocalData();
          }
        }
      } catch (err) {
        console.warn('Erreur chargement session auth:', err);
      } finally {
        setLoading(false);
      }
    }

    void initAuth();
  }, [clearSessionAndLocalData, updateIsDemo]);

  // Connexion standard (ne modifie pas le `loading` global d'init pour éviter de démonter Login en cas d'erreur)
  const login = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data.user) {
        const { data: remoteProfile, error: profileErr } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .maybeSingle();

        if (profileErr || !remoteProfile) {
          await supabase.auth.signOut().catch(() => {});
          await clearSessionAndLocalData();
          return {
            success: false,
            error:
              'Votre profil salarié est introuvable ou inaccessible. Contactez votre administrateur.',
          };
        }

        if (remoteProfile.is_active === false) {
          await supabase.auth.signOut().catch(() => {});
          await clearSessionAndLocalData();
          return {
            success: false,
            error: 'Ce compte salarié a été désactivé/archivé par un administrateur.',
          };
        }

        await db.profiles.put(remoteProfile);
        writeStoredFlag(LOCAL_STORAGE_ACTIVE_PROFILE_KEY, remoteProfile.id);
        removeStoredFlag(LOCAL_STORAGE_IS_DEMO_KEY);
        updateIsDemo(false);
        setProfile(remoteProfile);
        // Téléchargement immédiat et réconciliation des données distantes
        await syncEngine.pullRemoteData().catch(console.error);
        await pullRemoteChat().catch(console.error);
        await pullAllChantierDocuments().catch(console.error);
        return { success: true };
      }

      return { success: false, error: 'Utilisateur introuvable' };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Erreur inconnue',
      };
    }
  };

  // Connexion rapide démo (active uniquement si VITE_ENABLE_DEMO=true)
  const loginDemo = async (targetRole: UserRole, targetId?: string): Promise<void> => {
    if (!DEMO_ENABLED) {
      return;
    }

    // Active le marqueur Démo et purge la session JWT locale AVANT de vider le cache
    // afin d'éviter toute écriture concurrente de données distantes dans Dexie.
    writeStoredFlag(LOCAL_STORAGE_IS_DEMO_KEY, 'true');
    updateIsDemo(true);
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    if (typeof indexedDB !== 'undefined') {
      await db.chantier_documents.clear().catch(() => {});
    }

    const { INITIAL_PROFILES, ensureSeedData } = await import('../lib/demoSeed');
    await ensureSeedData();

    const matched = targetId
      ? INITIAL_PROFILES.find((p) => p.id === targetId) || INITIAL_PROFILES[0]
      : INITIAL_PROFILES.find((p) => p.role === targetRole) || INITIAL_PROFILES[0];
    await db.profiles.put(matched);
    writeStoredFlag(LOCAL_STORAGE_ACTIVE_PROFILE_KEY, matched.id);
    setProfile(matched);
  };

  const logout = async () => {
    try {
      if (navigator.onLine) {
        await supabase.auth.signOut().catch(() => {});
      }
    } finally {
      await clearSessionAndLocalData();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        profile,
        role: profile?.role ?? 'ouvrier',
        loading,
        isOnline,
        isDemo,
        login,
        loginDemo,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
