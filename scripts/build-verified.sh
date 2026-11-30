
#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${SITES_ENV_READY:-}" != "1" ]]; then
  exec bash "${script_dir}/sites-env.sh" -- "$0" "$@"
fi

command -v timeout || {
  echo "build-verified.sh requires GNU timeout." >&2
  exit 69
}

vite="${SITES_PROJECT_ROOT}/node_modules/.bin/vite"

if [[ ! -x "${vite}" ]]; then
  echo "Vite is unavailable. Run npm install first." >&2
  exit 69
fi

echo "Running bounded Vite + vinext + Nitro build..."

timeout \
  --signal=TERM \
  --kill-after="${SITES_BUILD_KILL_AFTER:-10s}" \
  "${SITES_BUILD_TIMEOUT:-3m}" \
  "${vite}" build
