/**
 * Client de l'API Geek Collection v1 (lecture seule).
 * Documentation : ../geekcollection/API.md (dépôt du site, à côté de celui-ci)
 */

export const API_BASE_URL = 'https://geekcollection.metalhorreur.fr/api/v1';

export type Account = {
  email: string;
  public_name: string | null;
  display_language: string;
};

export type Movie = {
  id: number;
  title: string;
  original_title: string;
  release_date: string | null;
  year: number | null;
  work_type: string;
  work_type_label: string;
  directors: string[];
  countries: string[];
  poster_url: string | null;
};

export type Edition = {
  id: number;
  name: string | null;
  edition: string | null;
  cover_url: string | null;
};

export type LibraryItem = {
  id: number;
  movie: Movie | null;
  edition: Edition | null;
  /** Meilleur support de `formats` (gardé par l'API pour les anciennes versions de l'application). */
  format: string | null;
  format_label: string | null;
  /**
   * Tous les supports de l'exemplaire (combo DVD + Blu-ray…), de VHS à 4K. Absent d'une copie locale
   * enregistrée avant l'ajout du champ, ou d'un serveur plus ancien : lire via `itemFormats()`.
   */
  formats?: string[];
  formats_label?: string | null;
  packaging: string | null;
  packaging_label: string | null;
  condition: string | null;
  condition_label: string | null;
  location: string | null;
  review: string | null;
  seen: boolean;
  loaned: boolean;
  added_at: string | null;
};

export type LibraryPage = {
  items: LibraryItem[];
  page: number;
  limit: number;
  total: number;
  pages: number;
};

/** Erreur renvoyée par l'API (`{"error": {"code", "message"}}`) ou erreur réseau (`network_error`). */
export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly retryAfter: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /**
   * Le jeton n'est plus valable (révoqué, mot de passe changé…) : il faut revenir à l'écran de connexion.
   * `missing_token` n'en fait pas partie : l'application envoie toujours le jeton, donc ce code signale
   * un en-tête `Authorization` perdu en route (configuration du serveur), pas une session expirée.
   */
  get isAuthError(): boolean {
    return this.status === 401 && this.code === 'invalid_token';
  }

  get isNetworkError(): boolean {
    return this.code === 'network_error';
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST';
  token?: string | null;
  body?: unknown;
  signal?: AbortSignal;
  /** Délai maximal d'une tentative (corps compris), en millisecondes. */
  timeoutMs?: number;
  /** Nombre de tentatives en cas d'erreur réseau ou de délai dépassé (GET : 3, POST : 1). */
  attempts?: number;
};

// Certains réseaux laissent une connexion bloquée avant même la poignée de main TCP (constaté sur
// une box : environ 1 connexion sur 4, quel que soit le site). Une nouvelle connexion passe presque
// toujours : mieux vaut un délai court et quelques tentatives qu'un long délai unique.
const GET_TIMEOUT_MS = 10_000;
const POST_TIMEOUT_MS = 20_000;
const GET_ATTEMPTS = 3;

/** Attente annulable par `signal`. */
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort);
  });
}

function abortError(): Error {
  const e = new Error('Requête annulée');
  e.name = 'AbortError';
  return e;
}

/**
 * Requête avec nouvelles tentatives. Seules les erreurs réseau et les délais dépassés sont retentés,
 * jamais une réponse du serveur (401, 429…). Un POST n'est pas retenté par défaut : la requête a pu
 * arriver au serveur avant la coupure (connexion, déconnexion).
 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const isGet = (options.method ?? 'GET') === 'GET';
  const attempts = Math.max(1, options.attempts ?? (isGet ? GET_ATTEMPTS : 1));
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestOnce<T>(path, options);
    } catch (e) {
      if (!(e instanceof ApiError && e.isNetworkError) || attempt >= attempts) throw e;
      console.warn(`API ${path} : tentative ${attempt}/${attempts} échouée (${e.message}), nouvelle tentative`);
      await wait(500 * attempt, options.signal);
    }
  }
}

async function requestOnce<T>(
  path: string,
  { method = 'GET', token, body, signal, timeoutMs }: RequestOptions,
): Promise<T> {
  timeoutMs ??= method === 'GET' ? GET_TIMEOUT_MS : POST_TIMEOUT_MS;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  // Contrôleur interne : annulé par l'appelant (`signal`) ou par le délai maximal.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', onAbort);

  let response: Response;
  let data: any = null;
  try {
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      if (response.status === 204) return undefined as T;
      try {
        data = await response.json();
      } catch (e) {
        if (controller.signal.aborted) throw e;
        // corps vide ou non JSON
      }
    } catch (e) {
      if (timedOut) {
        throw new ApiError('network_error', 'Geek Collection ne répond pas. Vérifie ta connexion.', 0);
      }
      if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) throw e;
      throw new ApiError('network_error', 'Impossible de joindre Geek Collection. Vérifie ta connexion.', 0);
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  if (!response.ok) {
    const retryHeader = response.headers.get('Retry-After');
    const code: string = data?.error?.code ?? 'server_error';
    let message: string = data?.error?.message ?? `Erreur du serveur (${response.status}).`;
    if (code === 'missing_token' && token) {
      message = "Le serveur n'a pas reçu le jeton d'accès envoyé par l'application (en-tête Authorization perdu : configuration du serveur).";
    }
    console.warn(`API ${method} ${path} → ${response.status} ${code}`);
    throw new ApiError(code, message, response.status, retryHeader ? Number(retryHeader) : null);
  }
  return data as T;
}

export function login(email: string, password: string, deviceName: string) {
  return request<{ token: string; token_type: string; user: Account }>('/login', {
    method: 'POST',
    body: { email, password, device_name: deviceName.slice(0, 100) },
  });
}

export function fetchMe(token: string, timeoutMs?: number) {
  return request<{ user: Account }>('/me', { token, timeoutMs });
}

export function logout(token: string) {
  return request<void>('/logout', { method: 'POST', token });
}

export type LibraryQuery = {
  search?: string;
  sort?: 'added' | 'title' | 'release_date';
  order?: 'asc' | 'desc';
  page?: number;
  limit?: number;
};

export function fetchLibraryPage(token: string, query: LibraryQuery = {}, signal?: AbortSignal) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.append(key, String(value));
  }
  return request<LibraryPage>(`/library?${params.toString()}`, { token, signal });
}

/**
 * Charge toute la bibliothèque, page par page (100 exemplaires par page).
 * Un ajout sur le site pendant le chargement décale les pages : un exemplaire peut alors revenir
 * deux fois, d'où le dédoublonnage par identifiant (la première occurrence est gardée).
 */
export async function fetchWholeLibrary(token: string, signal?: AbortSignal): Promise<LibraryItem[]> {
  const items = new Map<number, LibraryItem>();
  for (let page = 1; ; page++) {
    const data = await fetchLibraryPage(token, { sort: 'added', order: 'desc', limit: 100, page }, signal);
    for (const item of data.items) {
      if (!items.has(item.id)) items.set(item.id, item);
    }
    if (page >= data.pages) return [...items.values()];
  }
}
