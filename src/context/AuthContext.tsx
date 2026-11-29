import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { type Account, ApiError, fetchMe, login, logout } from '../api/client';
import { clearLibraryCache } from '../storage/libraryCache';
import { tokenStore } from '../storage/tokenStore';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

type AuthContextValue = {
  status: AuthStatus;
  token: string | null;
  account: Account | null;
  /** Message à afficher sur l'écran de connexion (session expirée), ou null. */
  notice: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** À appeler quand l'API répond `invalid_token` : retour à l'écran de connexion. */
  expireSession: (message?: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Délai de GET /me au lancement quand aucun compte n'est enregistré (l'écran de démarrage attend). */
const STARTUP_TIMEOUT_MS = 6_000; // par tentative (3 tentatives)

function deviceName(): string {
  const name = Constants.deviceName;
  return name ? `GeekCollection – ${name}` : 'GeekCollection Android';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Jeton de la session en cours, lisible sans attendre un rendu : une vérification de démarrage
  // qui répond après une déconnexion ne doit plus rien changer.
  const tokenRef = useRef<string | null>(null);

  const reset = useCallback(async () => {
    tokenRef.current = null;
    await tokenStore.clear();
    await clearLibraryCache();
    setToken(null);
    setAccount(null);
    setStatus('signedOut');
  }, []);

  // Au lancement : avec un jeton et un compte enregistrés, on ouvre tout de suite la bibliothèque
  // (copie locale) et GET /me vérifie le jeton en arrière-plan. Sans compte enregistré, on attend
  // /me, avec un délai court pour ne pas rester bloqué sur l'écran de démarrage.
  useEffect(() => {
    (async () => {
      const saved = await tokenStore.read();
      if (!saved) {
        setStatus('signedOut');
        return;
      }
      const savedAccount = await tokenStore.readAccount();
      const openSession = (user: Account | null) => {
        tokenRef.current = saved;
        setAccount(user);
        setToken(saved);
        setStatus('signedIn');
      };
      if (savedAccount) openSession(savedAccount);
      // Session ouverte puis fermée (déconnexion) pendant la vérification : on ne touche à rien.
      const superseded = () => savedAccount !== null && tokenRef.current !== saved;

      try {
        const { user } = await fetchMe(saved, savedAccount ? undefined : STARTUP_TIMEOUT_MS);
        if (superseded()) return;
        await tokenStore.saveAccount(user);
        openSession(user);
      } catch (e) {
        if (superseded()) return;
        if (e instanceof ApiError && e.isAuthError) {
          await reset();
          setNotice(e.message);
        } else if (!savedAccount) {
          // Hors ligne ou serveur indisponible : on garde la session et la copie locale.
          openSession(null);
        }
      }
    })();
  }, [reset]);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await login(email.trim(), password, deviceName());
    await tokenStore.save(result.token);
    await tokenStore.saveAccount(result.user);
    tokenRef.current = result.token;
    setNotice(null);
    setToken(result.token);
    setAccount(result.user);
    setStatus('signedIn');
  }, []);

  const signOut = useCallback(async () => {
    if (token) {
      try {
        await logout(token);
      } catch {
        // Même hors ligne, on oublie le jeton localement ; il reste révocable depuis le site.
      }
    }
    await reset();
  }, [token, reset]);

  const expireSession = useCallback(
    async (message?: string) => {
      await reset();
      setNotice(message ?? 'Ta session a expiré : reconnecte-toi.');
    },
    [reset],
  );

  const value = useMemo(
    () => ({ status, token, account, notice, signIn, signOut, expireSession }),
    [status, token, account, notice, signIn, signOut, expireSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}
