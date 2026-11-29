#!/usr/bin/env bash
#
# Compile l'APK de GeekCollection, le transfère sur le téléphone Android et l'installe,
# puis lance l'application.
#
# Usage :
#   ./install_on_phone.sh                  compile (release) puis installe sur le téléphone en USB
#   ./install_on_phone.sh --no-build       installe l'APK déjà compilé, sans recompiler
#   ./install_on_phone.sh --clean          régénère android/ avant de compiler (voir build_apk.sh)
#   ./install_on_phone.sh --wifi IP:PORT   passe par le débogage sans fil (adb connect)
#   ./install_on_phone.sh --serial ID      choisit l'appareil quand plusieurs sont branchés
#   ./install_on_phone.sh --help
#
# La compilation est confiée à ./build_apk.sh. Prérequis : environnement installé par
# ./setup_android_env.sh, téléphone en débogage USB (ou débogage sans fil déjà appairé).
# Détails : HOW_TO_BUILD.md.

set -euo pipefail

# --- Réglages ---------------------------------------------------------------

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ANDROID_DIR="$PROJECT_DIR/android"
APK="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
SDK_DIR="${ANDROID_HOME:-$HOME/Android/Sdk}"

BUILD=true
BUILD_ARGS=()
WIFI_TARGET=""
SERIAL="${ANDROID_SERIAL:-}"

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

usage() { sed -n '2,16p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# --- Arguments --------------------------------------------------------------

while (( $# > 0 )); do
  case "$1" in
    --no-build) BUILD=false ;;
    --clean)    BUILD_ARGS+=(--clean) ;;
    --wifi)     WIFI_TARGET="${2:-}"; [[ -n "$WIFI_TARGET" ]] || die "--wifi attend IP:PORT"; shift ;;
    --serial)   SERIAL="${2:-}"; [[ -n "$SERIAL" ]] || die "--serial attend l'identifiant de l'appareil"; shift ;;
    -h|--help)  usage; exit 0 ;;
    *)          usage; echo; die "Option inconnue : $1" ;;
  esac
  shift
done

# --- Outils -----------------------------------------------------------------

step "Outils"

export ANDROID_HOME="$SDK_DIR"
export PATH="$SDK_DIR/platform-tools:$PATH"
command -v adb >/dev/null || die "adb introuvable (attendu dans $SDK_DIR/platform-tools) : lance ./setup_android_env.sh"
ok "adb : $(command -v adb)"

# Identifiant Android de l'application, lu dans app.json.
PACKAGE="$(sed -nE 's/^ *"package": *"([^"]+)".*/\1/p' "$PROJECT_DIR/app.json" | head -n1)"
[[ -n "$PACKAGE" ]] || die "expo.android.package introuvable dans app.json"
ok "application : $PACKAGE"

# --- Téléphone --------------------------------------------------------------

step "Téléphone"

adb start-server >/dev/null 2>&1 || true

if [[ -n "$WIFI_TARGET" ]]; then
  out="$(adb connect "$WIFI_TARGET" 2>&1 || true)"
  [[ "$out" == *"connected"* && "$out" != *"cannot"* && "$out" != *"failed"* ]] \
    || die "Connexion Wi-Fi impossible ($out). Sur le téléphone : Options pour les développeurs › Débogage sans fil ; appairer d'abord avec « adb pair IP:PORT_D_APPAIRAGE »."
  SERIAL="$WIFI_TARGET"
  ok "connecté en Wi-Fi à $WIFI_TARGET"
fi

# Appareils vus par adb : « identifiant<TAB>état ».
mapfile -t DEVICES < <(adb devices | tail -n +2 | awk 'NF >= 2 { print $1 "\t" $2 }')

if [[ -z "$SERIAL" ]]; then
  ready=()
  for line in "${DEVICES[@]}"; do
    [[ "${line#*$'\t'}" == "device" ]] && ready+=("${line%%$'\t'*}")
  done
  if (( ${#ready[@]} == 0 )); then
    for line in "${DEVICES[@]}"; do
      case "${line#*$'\t'}" in
        unauthorized) die "Téléphone ${line%%$'\t'*} non autorisé : déverrouille-le et accepte « Autoriser le débogage USB »." ;;
        offline)      die "Téléphone ${line%%$'\t'*} hors ligne : débranche-le et rebranche-le (ou « adb kill-server »)." ;;
      esac
    done
    die "Aucun téléphone détecté. Branche-le en USB avec le débogage USB activé (voir INSTALL_ANDROID_SDK.md, étape 5)."
  fi
  if (( ${#ready[@]} > 1 )); then
    printf '    %s\n' "${ready[@]}" >&2
    die "Plusieurs appareils branchés : choisis-en un avec --serial ID."
  fi
  SERIAL="${ready[0]}"
fi

export ANDROID_SERIAL="$SERIAL"
state="$(adb get-state 2>/dev/null || true)"
[[ "$state" == "device" ]] || die "Appareil $SERIAL indisponible (état : ${state:-inconnu})."
model="$(adb shell getprop ro.product.model 2>/dev/null | tr -d '\r')"
version="$(adb shell getprop ro.build.version.release 2>/dev/null | tr -d '\r')"
ok "${model:-appareil} (Android ${version:-?}) — $SERIAL"

# --- Compilation ------------------------------------------------------------
# Après la détection du téléphone : on ne lance pas plusieurs minutes de compilation pour rien.

if $BUILD; then
  "$PROJECT_DIR/build_apk.sh" "${BUILD_ARGS[@]}"
else
  step "APK existant"
fi

[[ -f "$APK" ]] || die "APK introuvable : $APK (relance sans --no-build)"
ok "$(basename "$APK") — $(du -h "$APK" | cut -f1), $(date -r "$APK" '+%d/%m/%Y %H:%M')"

# --- Installation -----------------------------------------------------------

step "Transfert et installation"

install_apk() {
  local out
  out="$(adb install -r "$APK" 2>&1 || true)"
  echo "$out" | sed 's/^/    /'
  [[ "$out" == *Success* ]]
}

if ! install_apk; then
  # Version installée signée avec une autre clé (autre PC, autre build) : il faut la désinstaller,
  # ce qui efface ses données (connexion et copie locale de la bibliothèque).
  if adb shell pm list packages "$PACKAGE" | tr -d '\r' | grep -qx "package:$PACKAGE"; then
    warn "Installation refusée. Si l'erreur est INSTALL_FAILED_UPDATE_INCOMPATIBLE, la version déjà"
    warn "installée est signée avec une autre clé : il faut la désinstaller (déconnexion et copie"
    warn "locale effacées ; il suffira de se reconnecter)."
    if [[ -t 0 ]]; then
      read -r -p "  Désinstaller puis réinstaller ? [o/N] " answer
      if [[ "$answer" =~ ^[oOyY]$ ]]; then
        adb uninstall "$PACKAGE"
        install_apk || die "Installation impossible : voir le message ci-dessus."
      else
        die "Installation annulée."
      fi
    else
      die "Installation impossible. Pour forcer : adb uninstall $PACKAGE, puis relancer ce script."
    fi
  else
    die "Installation impossible : voir le message ci-dessus (place libre, version d'Android…)."
  fi
fi
ok "application installée"

# --- Lancement --------------------------------------------------------------

step "Lancement"
if adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; then
  ok "GeekCollection est ouverte sur le téléphone"
else
  warn "lancement automatique impossible : ouvre GeekCollection depuis le téléphone"
fi
