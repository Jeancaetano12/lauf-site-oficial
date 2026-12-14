#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
PROJECT_ROOT=$(cd -- "${SCRIPT_DIR}/.." && pwd)

cd "${PROJECT_ROOT}"

echo "=========================================================="
echo "🚀 LAUF - Bootstrap do Ambiente Local de Desenvolvimento"
echo "=========================================================="

NVM_DIR_TO_USE="${BOOTSTRAP_NVM_DIR:-${NVM_DIR:-${HOME}/.nvm}}"
SYSTEM_NODE_DIRS_RAW="${BOOTSTRAP_SYSTEM_NODE_DIRS:-/usr/local/bin:/usr/bin}"
COREPACK_USER_BIN="${BOOTSTRAP_COREPACK_BIN_DIR:-${HOME}/.local/bin}"

ORIGINAL_PATH="${PATH}"
SHADOWED_NODE_WARNING=""
NVM_SHELL_HINT=""

parse_node_major() {
  local v="${1:-}"
  if [[ "${v}" =~ ^v?([0-9]+) ]]; then
    echo "${BASH_REMATCH[1]}"
    return 0
  fi
  echo "0"
}

get_node_major_for_bin() {
  local bin_path="${1:-}"
  if [ -n "${bin_path}" ] && [ -x "${bin_path}" ]; then
    local v
    v=$("${bin_path}" -v 2>/dev/null || echo "")
    parse_node_major "${v}"
    return 0
  fi
  echo "0"
}

# 1. Verificação do Node.js
get_node_major() {
  if command -v node >/dev/null 2>&1; then
    local v
    v=$(node -v 2>/dev/null || echo "")
    parse_node_major "${v}"
    return 0
  fi
  echo "0"
}

prepend_path_dir() {
  local dir="${1:-}"
  if [ -z "${dir}" ] || [ ! -d "${dir}" ]; then
    return 0
  fi
  case ":${PATH}:" in
    *:"${dir}":*)
      # Move para o início do PATH para ter precedência sobre versões antigas
      local cleaned=""
      local IFS=":"
      local entry
      for entry in ${PATH}; do
        if [ -n "${entry}" ] && [ "${entry}" != "${dir}" ]; then
          cleaned="${cleaned:+${cleaned}:}${entry}"
        fi
      done
      export PATH="${dir}${cleaned:+:${cleaned}}"
      ;;
    *)
      export PATH="${dir}:${PATH}"
      ;;
  esac
  hash -r 2>/dev/null || true
}

find_system_node_24_dir() {
  local IFS=":"
  local dir
  for dir in ${SYSTEM_NODE_DIRS_RAW}; do
    if [ -x "${dir}/node" ]; then
      local major
      major=$(get_node_major_for_bin "${dir}/node")
      if [ "${major}" -ge 24 ]; then
        echo "${dir}"
        return 0
      fi
    fi
  done
  return 1
}

try_activate_nvm_node() {
  local nvm_script="${NVM_DIR_TO_USE}/nvm.sh"
  if [ ! -s "${nvm_script}" ]; then
    return 1
  fi

  local current_node_path
  current_node_path=$(command -v node 2>/dev/null || true)
  local current_is_nvm=false
  if [ -n "${current_node_path}" ] && [[ "${current_node_path}" == "${NVM_DIR_TO_USE}/"* ]]; then
    current_is_nvm=true
  fi

  # Só gerencia via NVM se o Node atual vier do NVM ou se não houver Node no sistema
  if [ "${current_is_nvm}" != "true" ] && [ -n "${current_node_path}" ]; then
    return 1
  fi

  local best_24=""
  local best_any=""
  local best_24_minor=-1
  local best_any_major=0
  local best_any_minor=-1

  if [ -d "${NVM_DIR_TO_USE}/versions/node" ]; then
    local ver_dir ver_name major minor
    for ver_dir in "${NVM_DIR_TO_USE}/versions/node"/v*; do
      [ -x "${ver_dir}/bin/node" ] || continue
      ver_name="${ver_dir##*/}"
      if [[ "${ver_name}" =~ ^v([0-9]+)\.([0-9]+) ]]; then
        major="${BASH_REMATCH[1]}"
        minor="${BASH_REMATCH[2]}"
        if [ "${major}" -eq 24 ] && [ "${minor}" -gt "${best_24_minor}" ]; then
          best_24="${ver_name}"
          best_24_minor="${minor}"
        fi
        if [ "${major}" -ge 24 ]; then
          if [ "${major}" -gt "${best_any_major}" ] || { [ "${major}" -eq "${best_any_major}" ] && [ "${minor}" -gt "${best_any_minor}" ]; }; then
            best_any="${ver_name}"
            best_any_major="${major}"
            best_any_minor="${minor}"
          fi
        fi
      fi
    done
  fi

  local target_ver="${best_24:-${best_any}}"
  local nvm_ok=false

  set +euo pipefail
  export NVM_DIR="${NVM_DIR_TO_USE}"
  # shellcheck disable=SC1090
  . "${nvm_script}" >/dev/null 2>&1 || true

  if command -v nvm >/dev/null 2>&1; then
    if [ -n "${target_ver}" ]; then
      if nvm use "${target_ver}" >/dev/null 2>&1; then
        nvm_ok=true
      fi
    elif [ "${current_is_nvm}" = "true" ]; then
      echo "ℹ NVM detectado sem versão >= 24 instalada. Instalando Node.js 24 LTS via NVM..."
      if nvm install 24 && nvm use 24 >/dev/null 2>&1; then
        target_ver=$(node -v 2>/dev/null || echo "24")
        nvm_ok=true
      fi
    fi
  fi
  set -euo pipefail
  hash -r 2>/dev/null || true

  if [ "${nvm_ok}" = "true" ] && [ "$(get_node_major)" -ge 24 ]; then
    NVM_SHELL_HINT="nvm use ${target_ver} && nvm alias default ${target_ver}"
    echo "✔ Node.js $(node -v) ativado via NVM nesta execução."
    return 0
  fi

  return 1
}

try_use_system_node_24() {
  local old_node_path old_node_ver sys_node_dir
  old_node_path=$(command -v node 2>/dev/null || true)
  old_node_ver=$(node -v 2>/dev/null || echo "nenhuma")

  sys_node_dir=$(find_system_node_24_dir || true)
  if [ -z "${sys_node_dir}" ]; then
    return 1
  fi

  prepend_path_dir "${sys_node_dir}"
  if [ "$(get_node_major)" -ge 24 ]; then
    if [ -n "${old_node_path}" ] && [ "${old_node_path}" != "${sys_node_dir}/node" ]; then
      SHADOWED_NODE_WARNING="O binário '${old_node_path}' (${old_node_ver}) estava na frente de '${sys_node_dir}/node' ($(node -v)) no seu PATH."
      echo "⚠ ${SHADOWED_NODE_WARNING}"
      echo "  Usando '${sys_node_dir}/node' ($(node -v)) durante este bootstrap."
    else
      echo "✔ Node.js compatível detectado em '${sys_node_dir}': $(node -v) (>= 24)"
    fi
    return 0
  fi

  return 1
}

NODE_MAJOR=$(get_node_major)

if [ "${NODE_MAJOR}" -ge 24 ]; then
  echo "✔ Node.js compatível detectado: $(node -v) (>= 24)"
else
  if [ "${NODE_MAJOR}" -eq 0 ]; then
    echo "ℹ Node.js não foi encontrado no sistema."
  else
    echo "⚠ Node.js $(node -v) ($(command -v node)) está abaixo da versão mínima exigida (>= 24)."
  fi

  if try_activate_nvm_node; then
    NODE_MAJOR=$(get_node_major)
  elif try_use_system_node_24; then
    NODE_MAJOR=$(get_node_major)
  fi
fi

if [ "${NODE_MAJOR}" -lt 24 ]; then
  echo "Iniciando provisionamento do Node.js 24 LTS..."

  # Validação do Sistema Operacional (restrito a Debian/Ubuntu)
  OS_RELEASE_FILE="${BOOTSTRAP_OS_RELEASE:-/etc/os-release}"
  if [ ! -f "${OS_RELEASE_FILE}" ]; then
    echo "🚨 ERRO: Não foi possível identificar a distribuição Linux (${OS_RELEASE_FILE} ausente)." >&2
    echo "Este script suporta provisionamento automático apenas em distribuições Debian ou Ubuntu." >&2
    echo "Por favor, instale o Node.js >= 24 manualmente: https://nodejs.org/" >&2
    exit 1
  fi

  IS_SUPPORTED_LINUX=false
  if grep -Eq '^(ID|ID_LIKE)=.*(ubuntu|debian)' "${OS_RELEASE_FILE}"; then
    IS_SUPPORTED_LINUX=true
  fi

  if [ "${IS_SUPPORTED_LINUX}" != "true" ] || ! command -v apt-get >/dev/null 2>&1; then
    echo "🚨 ERRO: Distribuição Linux ou gerenciador de pacotes não suportado automaticamente." >&2
    echo "O provisionamento automático requer Debian ou Ubuntu com gerenciador 'apt-get'." >&2
    echo "Por favor, instale o Node.js >= 24 manualmente usando o gerenciador de pacotes da sua distro: https://nodejs.org/" >&2
    exit 1
  fi

  if ! command -v curl >/dev/null 2>&1; then
    echo "Instalando curl..."
    sudo apt-get update
    sudo apt-get install -y curl
  fi

  echo "Baixando script de configuração oficial da NodeSource (Node 24.x)..."
  SETUP_SCRIPT_TMP=$(mktemp /tmp/nodesource_setup_XXXXXX.sh)
  curl -fsSL https://deb.nodesource.com/setup_24.x -o "${SETUP_SCRIPT_TMP}"
  
  echo "Executando script de repositório NodeSource..."
  sudo -E bash "${SETUP_SCRIPT_TMP}"
  rm -f "${SETUP_SCRIPT_TMP}"

  echo "Instalando nodejs..."
  sudo apt-get install -y nodejs
  hash -r 2>/dev/null || true

  # Revalidação (tratando sombreamento por versões antigas no PATH)
  NODE_MAJOR=$(get_node_major)
  if [ "${NODE_MAJOR}" -lt 24 ]; then
    try_use_system_node_24 || true
    NODE_MAJOR=$(get_node_major)
  fi

  if [ "${NODE_MAJOR}" -lt 24 ]; then
    echo "🚨 ERRO: Falha na validação do Node.js após instalação. Versão detectada: $(node -v 2>/dev/null || echo 'nenhuma')." >&2
    exit 1
  fi
  echo "✔ Node.js $(node -v) instalado com sucesso."
fi

# 2. Ativação e configuração do Corepack e pnpm
echo "Verificando Corepack..."
if ! command -v corepack >/dev/null 2>&1; then
  echo "Corepack ausente no runtime Node atual. Instalando versão aprovada (corepack@0.36.0)..."
  NPM_BIN_DIR=$(dirname -- "$(command -v npm)")
  if [ -w "${NPM_BIN_DIR}" ]; then
    npm install -g corepack@0.36.0
  else
    mkdir -p "${COREPACK_USER_BIN}"
    npm install -g --prefix "$(dirname -- "${COREPACK_USER_BIN}")" corepack@0.36.0
    prepend_path_dir "${COREPACK_USER_BIN}"
  fi
  hash -r 2>/dev/null || true
fi

echo "Ativando Corepack..."
COREPACK_BIN_DIR=$(dirname -- "$(command -v corepack)")
if [ -w "${COREPACK_BIN_DIR}" ]; then
  corepack enable
else
  mkdir -p "${COREPACK_USER_BIN}"
  prepend_path_dir "${COREPACK_USER_BIN}"
  corepack enable --install-directory "${COREPACK_USER_BIN}"
fi
hash -r 2>/dev/null || true

PACKAGE_PIN=""
if [ -f "package.json" ]; then
  PACKAGE_PIN=$(node -e "try { const p = require('./package.json').packageManager; if (p) process.stdout.write(p); } catch {}" 2>/dev/null || true)
fi

if [[ "${PACKAGE_PIN}" =~ ^pnpm@ ]]; then
  echo "Configurando pin oficial do gerenciador (${PACKAGE_PIN})..."
  corepack prepare "${PACKAGE_PIN}" --activate
else
  echo "⚠ Pin do packageManager não encontrado em package.json. Usando pnpm existente."
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "🚨 ERRO: pnpm não está acessível no PATH mesmo após ativação do Corepack." >&2
  exit 1
fi
echo "✔ pnpm operacional: v$(pnpm -v)"

# 3. Diagnóstico de Docker e Docker Compose (orientação apenas - sem instalação)
echo "----------------------------------------------------------"
echo "🔍 Diagnóstico de Contêineres (PostgreSQL Local)"
if command -v docker >/dev/null 2>&1; then
  echo "✔ Docker detectado: $(docker --version)"
  if docker compose version >/dev/null 2>&1; then
    echo "✔ Docker Compose detectado: $(docker compose version)"
  else
    echo "⚠ Docker Compose não encontrado."
    echo "  Para subir o banco de dados local com 'docker compose up -d postgres', instale o Docker Compose."
  fi
else
  echo "⚠ Docker não encontrado no PATH."
  echo "  O Docker é necessário para executar o banco de dados PostgreSQL localmente."
  echo "  Instalação do Docker: https://docs.docker.com/engine/install/"
fi

# 4. Instalação das dependências do monorepo
echo "----------------------------------------------------------"
echo "📦 Instalando dependências do projeto com pnpm..."
pnpm install

echo "=========================================================="
echo "✅ Bootstrap de desenvolvimento concluído com sucesso!"
if [ -n "${NVM_SHELL_HINT}" ]; then
  echo ""
  echo "⚠ ATENÇÃO (NVM): Como este script executa em um subshell, o seu terminal atual"
  echo "   pode continuar apontando para a versão anterior do Node. Execute:"
  echo "     ${NVM_SHELL_HINT}"
elif [ -n "${SHADOWED_NODE_WARNING}" ]; then
  echo ""
  echo "⚠ ATENÇÃO (PATH): ${SHADOWED_NODE_WARNING}"
  echo "   Atualize ou remova essa versão antiga no seu terminal (ex.: 'nvm install 24 && nvm alias default 24')"
  echo "   antes de rodar 'pnpm dev'."
fi
case ":${ORIGINAL_PATH}:" in
  *:"${COREPACK_USER_BIN}":*) ;;
  *)
    if [ -x "${COREPACK_USER_BIN}/pnpm" ] || [ -x "${COREPACK_USER_BIN}/corepack" ]; then
      echo ""
      echo "⚠ ATENÇÃO (PATH): Adicione '${COREPACK_USER_BIN}' ao PATH do seu shell (~/.bashrc ou ~/.zshrc)"
      echo "   se 'pnpm' não for encontrado no terminal."
    fi
    ;;
esac
echo "   Para iniciar o desenvolvimento:"
echo "     1. Suba o banco: docker compose up -d postgres"
echo "     2. Aplique migrações: pnpm db:migrate"
echo "     3. Popule dados: pnpm db:seed"
echo "     4. Inicie o servidor: pnpm dev"
echo "=========================================================="
