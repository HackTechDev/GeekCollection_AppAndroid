import { File, Paths } from 'expo-file-system';

import type { Account, LibraryItem } from '../api/client';

// Copie locale de la bibliothèque, pour la lecture hors ligne et la recherche instantanée.
// Un fichier JSON plutôt qu'AsyncStorage : une grosse collection dépasserait la taille d'une entrée.

export type CachedLibrary = {
  email: string;
  syncedAt: string;
  items: LibraryItem[];
};

const cacheFile = () => new File(Paths.document, 'library.json');

// Les écritures et l'effacement passent par une file : un effacement (déconnexion) attend la fin
// d'une écriture en cours au lieu de passer avant elle.
let queue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void> | void): Promise<void> {
  queue = queue.then(task).catch(() => {});
  return queue;
}

// Incrémentée à chaque effacement : une synchronisation lancée avant la déconnexion n'écrit plus rien.
let generation = 0;

/** À lire au début d'une synchronisation, puis à passer à `writeLibraryCache`. */
export function libraryCacheGeneration(): number {
  return generation;
}

export async function readLibraryCache(account: Account | null): Promise<CachedLibrary | null> {
  try {
    const file = cacheFile();
    if (!file.exists) return null;
    const data = JSON.parse(await file.text()) as CachedLibrary;
    // Ne jamais montrer la copie d'un autre compte.
    if (account && data.email !== account.email) return null;
    return data;
  } catch {
    return null;
  }
}

export function writeLibraryCache(data: CachedLibrary, expectedGeneration: number): Promise<void> {
  return enqueue(async () => {
    if (expectedGeneration !== generation) return; // effacée depuis (déconnexion)
    try {
      const file = cacheFile();
      if (!file.exists) file.create();
      await file.write(JSON.stringify(data));
    } catch (e) {
      console.warn('Copie locale non enregistrée', e);
    }
  });
}

export function clearLibraryCache(): Promise<void> {
  generation++;
  return enqueue(() => {
    try {
      const file = cacheFile();
      if (file.exists) file.delete();
    } catch {
      // rien à faire
    }
  });
}
