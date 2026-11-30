#!/usr/bin/env bash
#
# Compile l'APK autonome (release) de GeekCollection.
#
# Usage :
#   ./build_apk.sh               vérifie le code (TypeScript, lint) puis compile l'APK
#   ./build_apk.sh --clean       régénère android/ de zéro (après l'ajout ou le retrait d'un
#                                module natif ; sinon android/ est simplement mis à jour)
#   ./build_apk.sh --no-checks   compile sans lancer le typecheck ni le lint
#   ./build_apk.sh --help
#
# Résultat : android/app/build/outputs/apk/release/app-release.apk, copié aussi dans
# dist/geekcollection-<version>-build<n>.apk. Pour l'installer sur le téléphone : ./install_on_phone.sh.
# Prérequis : environnement installé par ./setup_android_env.sh. Détails : HOW_TO_BUILD.md.

set -euo pipefail

# --- Réglages ---------------------------------------------------------------

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ANDROID_DIR="$PROJECT_DIR/android"
APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
DIST_DIR="$PROJECT_DIR/dist"
JAVA_HOME_17=/usr/lib/jvm/java-17-openjdk-amd64
SDK_DIR="${ANDROID_HOME:-$HOME/Android/Sdk}"

CLEAN=false
CHECKS=true

# --- Affichage --------------------------------------------------------------

if [[ -t 1 ]]; then
  GREEN=$'\e[32m'; RED=$'\e[31m'; YELLOW=$'\e[33m'; BOLD=$'\e[1m'; RESET=$'\e[0m'
else
  GREEN=''; RED=''; YELLOW=''; BOLD=''; RESET=''
fi
step() { echo; echo "${BOLD}== $* ==${RESET}"; }
ok()   { echo "  ${GREEN}✔${RESET} $*"; }
warn() { echo "  ${YELLOW}!${RESET} $*"; }
die()  { echo "  ${RED}✘${RESET} $*" >&2; exit 1; }

usage() { sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# --- Arguments --------------------------------------------------------------

while (( $# > 0 )); do
  case "$1" in
    --clean)     CLEAN=true ;;
    --no-checks) CHECKS=false ;;
    -h|--help)   usage; exit 0 ;;
    *)           usage; echo; die "Option inconnue : $1" ;;
  esac
  shift
done

cd "$PROJECT_DIR"
START=$SECONDS

# --- Outils -----------------------------------------------------------------

step "Outils"

if [[ -d "$JAVA_HOME_17" ]]; then
  export JAVA_HOME="$JAVA_HOME_17"
  export PATH="$JAVA_HOME/bin:$PATH"
fi
[[ -n "${JAVA_HOME:-}" && -x "${JAVA_HOME}/bin/java" ]] || die "JDK 17 introuvable : lance ./setup_android_env.sh"
ok "Java : $JAVA_HOME"

[[ -d "$SDK_DIR/platform-tools" ]] || die "SDK Android introuvable dans $SDK_DIR : lance ./setup_android_env.sh"
export ANDROID_HOME="$SDK_DIR"
ok "SDK Android : $ANDROID_HOME"

command -v npx >/dev/null || die "npx introuvable : installe Node.js"
ok "Node.js : $(node --version)"

VERSION="$(sed -nE 's/^ *"version": *"([^"]+)".*/\1/p' app.json | head -n1)"
ok "GeekCollection ${VERSION:-?}"

# --- Dépendances ------------------------------------------------------------

step "Dépendances"
if [[ ! -d node_modules ]]; then
  warn "node_modules absent : installation"
  npm install --legacy-peer-deps
elif [[ package.json -nt node_modules || package-lock.json -nt node_modules ]]; then
  warn "package.json a changé depuis la dernière installation : mise à jour"
  npm install --legacy-peer-deps
  touch node_modules
fi
ok "node_modules à jour"

# --- Vérifications du code --------------------------------------------------

if $CHECKS; then
  step "Vérification du code"
  npx tsc --noEmit || die "Erreurs TypeScript : corrige-les (ou --no-checks pour compiler quand même)."
  ok "TypeScript"
  npx expo lint || die "Erreurs de lint : corrige-les (ou --no-checks pour compiler quand même)."
  ok "lint"
fi

# --- Projet natif -----------------------------------------------------------

# android/ est généré depuis app.json (Continuous Native Generation), jamais modifié à la main.
step "Projet Android natif"
if $CLEAN; then
  CI=1 npx expo prebuild --platform android --clean
  ok "android/ régénéré"
else
  # Toujours relancé (quelques secondes) : app.config.js calcule le versionCode depuis git, et
  # app.json règle les architectures compilées (expo-build-properties) ; prebuild les reporte dans android/.
  CI=1 npx expo prebuild --platform android
  ok "android/ à jour (app.json, app.config.js)"
fi
BUILD_NUMBER="$(sed -nE 's/^ *versionCode +([0-9]+).*/\1/p' "$ANDROID_DIR/app/build.gradle" | head -n1)"
ARCHS="$(sed -nE 's/^reactNativeArchitectures=(.*)/\1/p' "$ANDROID_DIR/gradle.properties" | head -n1)"
ok "build ${BUILD_NUMBER:-?} — architectures : ${ARCHS:-toutes}"

# --- Compilation ------------------------------------------------------------

step "Compilation de l'APK (release)"
(cd "$ANDROID_DIR" && ./gradlew assembleRelease)
[[ -f "$APK" ]] || die "Compilation terminée mais APK introuvable : $APK"

mkdir -p "$DIST_DIR"
DIST_APK="$DIST_DIR/geekcollection-${VERSION:-release}-build${BUILD_NUMBER:-0}.apk"
cp "$APK" "$DIST_APK"

ELAPSED=$((SECONDS - START))
ok "APK compilé en $((ELAPSED / 60)) min $((ELAPSED % 60)) s — $(du -h "$APK" | cut -f1)"
echo "    $APK"
echo "    $DIST_APK"
echo
echo "Pour l'installer sur le téléphone : ./install_on_phone.sh --no-build"
