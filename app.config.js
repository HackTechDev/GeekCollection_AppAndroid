// Configuration Expo calculée à la compilation. La configuration fixe reste dans app.json ;
// ce fichier y ajoute le numéro de build et les informations de version, tirés de git.
//
// - android.versionCode : nombre de commits de la branche. Il augmente à chaque commit, ce qu'Android
//   exige pour accepter une mise à jour.
// - extra.build : affiché dans « Mon compte » (numéro de build, commit, date de compilation).
//
// android/ est généré depuis cette configuration : build_apk.sh relance « expo prebuild » à chaque
// compilation pour que le nouveau versionCode y soit reporté.

const { execSync } = require('node:child_process');

function git(command) {
  try {
    return execSync(`git ${command}`, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return null; // pas de dépôt git (archive, CI sans historique)
  }
}

module.exports = ({ config }) => {
  const count = Number(git('rev-list --count HEAD')) || 1;
  const commit = git('rev-parse --short HEAD');
  // Modifications non commitées : le build ne correspond exactement à aucun commit.
  const dirty = git('status --porcelain') ? true : false;

  return {
    ...config,
    android: { ...config.android, versionCode: count },
    extra: {
      ...config.extra,
      build: {
        number: count,
        commit,
        dirty,
        date: new Date().toISOString(),
      },
    },
  };
};
