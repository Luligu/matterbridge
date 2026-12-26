#!/usr/bin/env bash
#
# Print the environment banner of a macOS host.
#
# Usage on a macOS host (not a container):
#   bash docs/scripts/info-macos.sh
#   curl -4 -fsSL https://matterbridge.io/scripts/info-macos.sh | bash
#
# The runtime lines are selected from the commands actually present, so the same script covers
# hosts that ship Node.js only, Bun only, and both. CPU temperature is shown when macmon
# (brew install macmon) or osx-cpu-temp is installed.
#

set -euo pipefail

OS_NAME=$(sw_vers -productName 2>/dev/null || echo 'unknown')
OS_VERSION=$(sw_vers -productVersion 2>/dev/null || echo 'unknown')
OS_BUILD=$(sw_vers -buildVersion 2>/dev/null || echo 'unknown')
CHIP=$(sysctl -n machdep.cpu.brand_string 2>/dev/null || true)
MODEL=$(sysctl -n hw.model 2>/dev/null || true)
echo "🖥️ OS: $OS_NAME $OS_VERSION (Build $OS_BUILD)"
echo "🧱 Architecture: $(uname -m)"
echo "🧩 Kernel: Darwin $(uname -r)"
echo "⚙️ Chip: ${CHIP:-unknown}${MODEL:+ ($MODEL)}"
echo "👤 User: $(whoami)"
echo "🏷️ Hostname: $(hostname -s)"
echo "📅 Date: $(date)"

# macOS "uptime" has no "-p" flag, so uptime is computed from the boot time.
BOOT_SEC=$(sysctl -n kern.boottime 2>/dev/null | awk '{ for (i = 1; i <= NF; i++) if ($i == "sec") { sub(/[^0-9].*$/, "", $(i + 2)); print $(i + 2); exit } }' | tr -d '}' || true)
if [ -n "$BOOT_SEC" ] && [ "$BOOT_SEC" -gt 0 ] 2>/dev/null; then
  UPTIME_SEC=$(( $(date +%s) - BOOT_SEC ))
  UPTIME_DAYS=$(( UPTIME_SEC / 86400 ))
  UPTIME_HOURS=$(( (UPTIME_SEC % 86400) / 3600 ))
  UPTIME_MINS=$(( (UPTIME_SEC % 3600) / 60 ))
  UPTIME=$(printf '%d:%02d' "$UPTIME_HOURS" "$UPTIME_MINS")
  if [ "$UPTIME_DAYS" -eq 1 ]; then
    UPTIME="1 day, $UPTIME"
  elif [ "$UPTIME_DAYS" -gt 1 ]; then
    UPTIME="${UPTIME_DAYS} days, $UPTIME"
  fi
  echo "⏳ Uptime: $UPTIME"
else
  echo "⏳ Uptime: unavailable"
fi

# macOS has no "free" command, so memory pages come from vm_stat and the total from sysctl.
if command -v vm_stat >/dev/null 2>&1; then
  PAGE_SIZE=$(vm_stat 2>/dev/null | awk '/page size of/ { sub(/.*page size of /, "", $0); sub(/[^0-9].*$/, "", $1); print $1; exit }')
  MEM_ACTIVE=$(vm_stat 2>/dev/null | awk '/Pages active/ { gsub(/[^0-9]/, "", $3); print $3; exit }')
  MEM_WIRED=$(vm_stat 2>/dev/null | awk '/Pages wired down/ { gsub(/[^0-9]/, "", $4); print $4; exit }')
  MEM_COMP=$(vm_stat 2>/dev/null | awk '/Pages occupied by compressor/ { gsub(/[^0-9]/, "", $5); print $5; exit }')
  MEM_TOTAL=$(sysctl -n hw.memsize 2>/dev/null || echo 0)
  MEM_ACTIVE=${MEM_ACTIVE:-0}
  MEM_WIRED=${MEM_WIRED:-0}
  MEM_COMP=${MEM_COMP:-0}
  if [ -n "$PAGE_SIZE" ] && [ "$PAGE_SIZE" -gt 0 ] 2>/dev/null && [ "$MEM_TOTAL" -gt 0 ] 2>/dev/null; then
    MEM_USED=$(( (MEM_ACTIVE + MEM_WIRED + MEM_COMP) * PAGE_SIZE ))
    echo "🧠 Memory: $(( MEM_USED / 1073741824 ))Gi / $(( MEM_TOTAL / 1073741824 ))Gi"
  else
    echo "🧠 Memory: unavailable"
  fi
else
  echo "🧠 Memory: unavailable"
fi

# On macOS there is no "ip" command, so addresses come from the default route and per-interface
# "ifconfig"/"ipconfig" lookups. The default interface is never assumed to be en0.
DEFAULT_IF=$(route -n get default 2>/dev/null | awk '/interface:/ { print $2; exit }' || true)
[ -n "$DEFAULT_IF" ] || DEFAULT_IF=$(ifconfig -l 2>/dev/null | awk '{ for (i = 1; i <= NF; i++) if ($i ~ /^en[0-9]+$/) { print $i; exit } }' || true)
if [ -n "$DEFAULT_IF" ]; then
  IPV4=$(ipconfig getifaddr "$DEFAULT_IF" 2>/dev/null || true)
  if [ -z "$IPV4" ]; then
    IPV4=$(ifconfig "$DEFAULT_IF" 2>/dev/null | awk '$1 == "inet" && $2 !~ /^127\./ { print $2; exit }' || true)
  fi
  IPV6=$(ifconfig "$DEFAULT_IF" 2>/dev/null | awk '$1 == "inet6" && $2 !~ /^fe80/ { print $2; exit }' || true)
else
  IPV4=""
  IPV6=""
fi
echo "🌐 IPv4: ${IPV4:-unavailable}"
echo "🌐 IPv6: ${IPV6:-none}"

# The default gateway is the router that serves the host, the macOS analog of the container
# "Docker gateway" line (host.docker.internal and gateway.docker.internal are container names).
GATEWAY=$(route -n get default 2>/dev/null | awk '/gateway:/ { print $2; exit }' || true)
echo "🚪 Gateway: ${GATEWAY:-unavailable}"

# CPU temperature: macOS has no /sys, so it is read from macmon (Apple Silicon, sudoless) or
# osx-cpu-temp when either is installed; otherwise it is reported as unavailable.
CPU_TEMP=""
GPU_TEMP=""
if command -v macmon >/dev/null 2>&1; then
  MACMON_JSON=$(macmon pipe -s 1 -i 100 2>/dev/null || true)
  CPU_TEMP=$(printf '%s\n' "$MACMON_JSON" | awk 'match($0, /"cpu_temp_avg": *[0-9][0-9.]*/) { s = substr($0, RSTART, RLENGTH); sub(/.*: */, "", s); printf "%.1f", s; exit }')
  GPU_TEMP=$(printf '%s\n' "$MACMON_JSON" | awk 'match($0, /"gpu_temp_avg": *[0-9][0-9.]*/) { s = substr($0, RSTART, RLENGTH); sub(/.*: */, "", s); printf "%.1f", s; exit }')
fi
if [ -z "$CPU_TEMP" ] && command -v osx-cpu-temp >/dev/null 2>&1; then
  CPU_TEMP=$(osx-cpu-temp 2>/dev/null | awk 'match($0, /[0-9]+(\.[0-9]+)?/) { s = substr($0, RSTART, RLENGTH); printf "%.1f", s; exit }' || true)
fi
if [ -n "$CPU_TEMP" ]; then
  echo "🌡️ CPU Temp: ${CPU_TEMP}°C"
else
  echo "🌡️ CPU Temp: unavailable"
fi
[ -z "$GPU_TEMP" ] || echo "🌡️ GPU Temp: ${GPU_TEMP}°C"

# Bun-based installs ship a "node" (and sometimes "npm") shim that forwards to bun, so the presence
# of the command is not enough: accept it only when it answers with a real version string.
NODE_VERSION_OUTPUT="$(node -v 2>/dev/null || true)"
case "$NODE_VERSION_OUTPUT" in
  v[0-9]*)
    echo "🟢 Node.js version: $NODE_VERSION_OUTPUT"
    echo "📍 Node.js location: $(command -v node)"
    NPM_VERSION_OUTPUT="$(npm -v 2>/dev/null || true)"
    case "$NPM_VERSION_OUTPUT" in
      [0-9]*)
        echo "🟣 Npm version: $NPM_VERSION_OUTPUT"
        echo "🗃️ Npm cache: $(npm config get cache)"
        echo "📦 Npm global prefix: $(npm root -g)"
        ;;
    esac
    ;;
esac

if command -v bun >/dev/null 2>&1; then
  BUN_ROOT="${BUN_INSTALL:-$HOME/.bun}"
  echo "🥟 Bun version: $(bun -v)"
  echo "📍 Bun location: $(command -v bun)"
  echo "📁 Bun install: $BUN_ROOT (BUN_INSTALL=${BUN_INSTALL:-undefined})"
  echo "📂 Bun bin: ${BUN_INSTALL_BIN:-$BUN_ROOT/bin} (BUN_INSTALL_BIN=${BUN_INSTALL_BIN:-undefined})"
  echo "🗃️ Bun cache: ${BUN_INSTALL_CACHE_DIR:-$BUN_ROOT/install/cache} (BUN_INSTALL_CACHE_DIR=${BUN_INSTALL_CACHE_DIR:-undefined})"
  echo "📦 Bun global prefix: $BUN_ROOT/install/global/node_modules"
fi

# Homebrew is the usual package manager on a macOS host, so it is reported when installed.
if command -v brew >/dev/null 2>&1; then
  BREW_VERSION=$(brew --version 2>/dev/null | head -1 | awk '{print $2}' || true)
  echo "🍺 Homebrew version: ${BREW_VERSION:-unknown}"
else
  echo "🍺 Homebrew: not installed"
fi

# The Docker CLI is only present when it is installed on the host, so the version line is printed
# from the command output and falls back to a "not installed" note.
if DOCKER_VER="$(docker -v 2>/dev/null)"; then
  echo "🐳 $DOCKER_VER"
  # The CLI can be installed without a reachable daemon, so a failing "docker ps" is reported as such
  # instead of being shown as an empty container list.
  if DOCKER_PS="$(docker ps --format '{{.Names}} ({{.Image}}) - {{.Status}}' 2>/dev/null)"; then
    if [ -n "$DOCKER_PS" ]; then
      echo "$DOCKER_PS" | sed 's/^/  🚢 /'
    else
      echo "  🚢 No running containers"
    fi
  else
    echo "  🚢 Docker daemon not reachable"
  fi
else
  echo "🐳 Docker: not installed"
fi

# Tailscale and native Matterbridge are reported only when they are installed on the host.
if [ -d /Applications/Tailscale.app ] || command -v tailscale >/dev/null 2>&1; then
  if pgrep -f 'Tailscale.app/Contents/MacOS/Tailscale|tailscaled' >/dev/null 2>&1; then
    echo "🌍 Tailscale: running"
  else
    echo "🌍 Tailscale: not running"
  fi
fi
if command -v matterbridge >/dev/null 2>&1; then
  if pgrep -f 'matterbridge --homedir' >/dev/null 2>&1; then
    echo "🏠 Native Matterbridge: running"
  else
    echo "🏠 Native Matterbridge: not running"
  fi
fi
