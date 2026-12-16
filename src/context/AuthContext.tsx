import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { db, INITIAL_PROFILES, ensureSeedData } from '../lib/db';
import { syncEngine } from '../lib/sync';
import { pullRemoteChat } from '../lib/chatService';
import { pullAllChantierDocuments } from '../lib/chantierDocumentsService';
import type { Profile, UserRole } from '../types/database';
import { AuthContext } from './auth-context-base';

const LOCAL_STORAGE_ACTIVE_PROFILE_KEY = 'paysage_active_profile_id';
const LOCAL_STORAGE_IS_DEMO_KEY = 'paysage_is_demo';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Écouteur réseau En ligne / Hors ligne
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Initialisation de la session et du profil
  useEffect(() => {
    async function initAuth() {
      try {
        const wasDemo = localStorage.getItem(LOCAL_STORAGE_IS_DEMO_KEY) === 'true';
        setIsDemo(wasDemo);

        // Le jeu de données démo n'est injecté qu'en mode Démo explicite
        if (wasDemo) {
          await ensureSeedData();
        }

        // 1. Restaurer immédiatement le profil local (mode offline-first instantané)
        const savedProfileId = localStorage.getItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY);
        if (savedProfileId) {
          const cached = await db.profiles.get(savedProfileId);
          if (cached && cached.is_active !== false) {
            setProfile(cached);
          } else if (cached && cached.is_active === false) {
            localStorage.removeItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY);
            setProfile(null);
          }
        }

        // 2. Si en ligne, vérifier et synchroniser avec la session Supabase
        if (navigator.onLine) {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user) {
            setIsDemo(false);
            localStorage.removeItem(LOCAL_STORAGE_IS_DEMO_KEY);

            const { data: remoteProfile } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .single();

            if (remoteProfile) {
              if (remoteProfile.is_active === false) {
                await supabase.auth.signOut().catch(() => {});
                localStorage.removeItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY);
                await db.profiles.put(remoteProfile);
                setProfile(null);
                return;
              }
              await db.profiles.put(remoteProfile);
              localStorage.setItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY, remoteProfile.id);
              setProfile(remoteProfile);
            }

            // Récupère les chantiers, affectations, pointages, messagerie et documents depuis Supabase
            await syncEngine.pullRemoteData();
            await syncEngine.triggerSync();
            await pullRemoteChat();
            await pullAllChantierDocuments();
          } else if (!savedProfileId) {
            setProfile(null);
          }
        }
      } catch (err) {
        console.warn('Erreur chargement session auth:', err);
      } finally {
        setLoading(false);
      }
    }

    initAuth();
  }, []);

  // Connexion standard Supabase (ne modifie pas le `loading` global d'init pour éviter de démonter Login en cas d'erreur)
  const login = async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data.user) {
        // Tenter de charger le profil
        const { data: remoteProfile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();

        if (remoteProfile && remoteProfile.is_active === false) {
          await supabase.auth.signOut().catch(() => {});
          localStorage.removeItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY);
          await db.profiles.put(remoteProfile);
          setProfile(null);
          return {
            success: false,
            error: 'Ce compte salarié a été désactivé/archivé par un administrateur.',
          };
        }

        const userProfile: Profile = remoteProfile || {
          id: data.user.id,
          nom: 'Utilisateur',
          prenom: data.user.email?.split('@')[0] || 'Ouvrier',
          role: 'ouvrier',
          email: data.user.email,
        };

        await db.profiles.put(userProfile);
        localStorage.setItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY, userProfile.id);
        localStorage.removeItem(LOCAL_STORAGE_IS_DEMO_KEY);
        setIsDemo(false);
        setProfile(userProfile);
        // Téléchargement immédiat et réconciliation de tous les chantiers, affectations, pointages, messagerie et documents de Supabase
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

  // Connexion rapide démo (pour tests instantanés ouvrier / chef d'équipe)
  const loginDemo = async (targetRole: UserRole, targetId?: string): Promise<void> => {
    // Active le marqueur Démo et purge la session JWT locale AVANT de vider le cache
    // afin d'éviter toute écriture concurrente de données distantes dans Dexie.
    localStorage.setItem(LOCAL_STORAGE_IS_DEMO_KEY, 'true');
    setIsDemo(true);
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    if (typeof indexedDB !== 'undefined') {
      await db.chantier_documents.clear().catch(() => {});
    }
    await ensureSeedData();

    const matched = targetId
      ? INITIAL_PROFILES.find((p) => p.id === targetId) || INITIAL_PROFILES[0]
      : INITIAL_PROFILES.find((p) => p.role === targetRole) || INITIAL_PROFILES[0];
    await db.profiles.put(matched);
    localStorage.setItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY, matched.id);
    setProfile(matched);
  };

  const logout = async () => {
    try {
      if (navigator.onLine) {
        await supabase.auth.signOut().catch(() => {});
      }
    } finally {
      if (typeof indexedDB !== 'undefined') {
        await db.chantier_documents.clear().catch(() => {});
      }
      localStorage.removeItem(LOCAL_STORAGE_ACTIVE_PROFILE_KEY);
      localStorage.removeItem(LOCAL_STORAGE_IS_DEMO_KEY);
      setIsDemo(false);
      setProfile(null);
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
