#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
PROJECT_ROOT=$(cd -- "${SCRIPT_DIR}/.." && pwd)
BOOTSTRAP_SCRIPT="${PROJECT_ROOT}/scripts/bootstrap-dev.sh"

fail() {
  echo "TEST FAIL: $*" >&2
  exit 1
}

pass() {
  echo "TEST PASS: $*"
}

TMP_TEST_DIR=$(mktemp -d /tmp/test-bootstrap-dev-XXXXXX)
cleanup() {
  chmod -R u+w "${TMP_TEST_DIR}" 2>/dev/null || true
  rm -rf "${TMP_TEST_DIR}"
}
trap cleanup EXIT

mkdir -p \
  "${TMP_TEST_DIR}/bin" \
  "${TMP_TEST_DIR}/sysbin" \
  "${TMP_TEST_DIR}/sysnode" \
  "${TMP_TEST_DIR}/etc" \
  "${TMP_TEST_DIR}/log" \
  "${TMP_TEST_DIR}/user-bin"

# Isola utilitários básicos do sistema sem expor node/npm/corepack/pnpm reais do host
for tool in bash sh env basename cat chmod dirname grep head id mkdir mktemp rm sed sort tr touch wc; do
  if tool_path=$(command -v "${tool}" 2>/dev/null); then
    ln -sf "${tool_path}" "${TMP_TEST_DIR}/sysbin/${tool}"
  fi
done

MOCK_LOG="${TMP_TEST_DIR}/log/calls.log"
touch "${MOCK_LOG}"

# Helper para criar binários falsos (mocks)
make_mock() {
  local name=$1
  local body=$2
  local dir=${3:-"${TMP_TEST_DIR}/bin"}
  mkdir -p "${dir}"
  cat <<EOF > "${dir}/${name}"
#!/usr/bin/env bash
echo "${name} \$*" >> "${MOCK_LOG}"
${body}
EOF
  chmod +x "${dir}/${name}"
}

export PATH="${TMP_TEST_DIR}/bin:${TMP_TEST_DIR}/sysbin"
export BOOTSTRAP_OS_RELEASE="${TMP_TEST_DIR}/etc/os-release"
export BOOTSTRAP_NVM_DIR="${TMP_TEST_DIR}/no-nvm"
export BOOTSTRAP_SYSTEM_NODE_DIRS="${TMP_TEST_DIR}/sysnode"
export BOOTSTRAP_COREPACK_BIN_DIR="${TMP_TEST_DIR}/user-bin"

echo "=== Iniciando Smoke Tests do bootstrap-dev.sh ==="

# --- Cenário 1: Node >= 24 compatível já instalado ---
echo "--- Cenário 1: Node 24+ já presente (nenhuma instalação deve ocorrer) ---"
: > "${MOCK_LOG}"
cat <<'EOF' > "${TMP_TEST_DIR}/etc/os-release"
ID=ubuntu
VERSION_ID="24.04"
EOF

make_mock "node" '
if [ "${1:-}" = "-v" ]; then
  echo "v24.2.0"
  exit 0
fi
if [ "${1:-}" = "-e" ]; then
  echo "pnpm@11.19.0"
  exit 0
fi
'
make_mock "corepack" '
echo "corepack $*"
exit 0
'
make_mock "pnpm" '
echo "11.19.0"
exit 0
'
make_mock "docker" '
echo "Docker version 28.0.0"
exit 0
'
make_mock "apt-get" '
echo "ERRO: apt-get não deveria ser chamado no Cenário 1" >&2
exit 1
'
make_mock "sudo" '
echo "ERRO: sudo não deveria ser chamado no Cenário 1" >&2
exit 1
'
make_mock "curl" '
echo "ERRO: curl não deveria ser chamado no Cenário 1" >&2
exit 1
'

bash "${BOOTSTRAP_SCRIPT}" > "${TMP_TEST_DIR}/output_c1.txt" 2>&1 || fail "Cenário 1 falhou na execução"

if grep -q "apt-get" "${MOCK_LOG}"; then
  fail "Cenário 1 chamou apt-get indevidamente"
fi
if grep -q "sudo" "${MOCK_LOG}"; then
  fail "Cenário 1 chamou sudo indevidamente"
fi
if grep -q "curl" "${MOCK_LOG}"; then
  fail "Cenário 1 chamou curl indevidamente"
fi
pass "Cenário 1: Node compatível preservado sem chamadas de rede ou privilégio"

# --- Cenário 2: Sistema não-Debian/Ubuntu (deve abortar com diagnóstico em pt-BR) ---
echo "--- Cenário 2: Sistema não suportado (ex: Fedora) ---"
: > "${MOCK_LOG}"
cat <<'EOF' > "${TMP_TEST_DIR}/etc/os-release"
ID=fedora
VERSION_ID="40"
EOF

# Node obsoleto para acionar a rota de instalação
make_mock "node" '
echo "v20.0.0"
exit 0
'

set +e
bash "${BOOTSTRAP_SCRIPT}" > "${TMP_TEST_DIR}/output_c2.txt" 2>&1
C2_EXIT=$?
set -e

if [ "${C2_EXIT}" -eq 0 ]; then
  fail "Cenário 2 deveria retornar código não-zero para sistema não suportado"
fi
if ! grep -qi "Debian" "${TMP_TEST_DIR}/output_c2.txt" && ! grep -qi "Ubuntu" "${TMP_TEST_DIR}/output_c2.txt"; then
  fail "Cenário 2 não apresentou orientação explicativa mencionando Debian/Ubuntu"
fi
if grep -q "dnf" "${MOCK_LOG}" || grep -q "yum" "${MOCK_LOG}" || grep -q "pacman" "${MOCK_LOG}"; then
  fail "Cenário 2 tentou usar gerenciador alternativo automaticamente"
fi
pass "Cenário 2: Sistema não suportado encerra com erro claro e sem efeitos colaterais"

# --- Cenário 3: Node ausente em Ubuntu (instalação segura via NodeSource) ---
echo "--- Cenário 3: Node ausente em Ubuntu (instalação via NodeSource sem pipe remoto) ---"
: > "${MOCK_LOG}"
cat <<'EOF' > "${TMP_TEST_DIR}/etc/os-release"
ID=ubuntu
VERSION_ID="22.04"
EOF

# Remove node mock temporariamente para simular ausência
rm -f "${TMP_TEST_DIR}/bin/node"

make_mock "curl" '
for arg in "$@"; do
  if [[ "$arg" == */setup_24.x* ]]; then
    out_file="${@: -1}"
    echo "#!/usr/bin/env bash" > "$out_file"
    echo "echo nodesource-script-executed" >> "$out_file"
    chmod +x "$out_file"
    exit 0
  fi
done
exit 0
'
make_mock "sudo" '
while [ $# -gt 0 ] && [[ "$1" == -* ]]; do
  shift
done
"$@"
'
make_mock "apt-get" '
if [ "${1:-}" = "install" ]; then
  cat <<EON > "'"${TMP_TEST_DIR}"'/bin/node"
#!/usr/bin/env bash
if [ "\${1:-}" = "-v" ]; then
  echo "v24.0.0"
  exit 0
fi
if [ "\${1:-}" = "-e" ]; then
  echo "pnpm@11.19.0"
  exit 0
fi
EON
  chmod +x "'"${TMP_TEST_DIR}"'/bin/node"
fi
exit 0
'

bash "${BOOTSTRAP_SCRIPT}" > "${TMP_TEST_DIR}/output_c3.txt" 2>&1 || {
  echo "--- Detalhes do erro no Cenário 3 ---"
  cat "${TMP_TEST_DIR}/output_c3.txt"
  fail "Cenário 3 falhou na execução"
}

if ! grep -q "curl" "${MOCK_LOG}"; then
  fail "Cenário 3 não invocou curl para baixar NodeSource"
fi
if ! grep -q "apt-get install.*nodejs" "${MOCK_LOG}"; then
  fail "Cenário 3 não instalou nodejs via apt-get"
fi
pass "Cenário 3: Node ausente instalado com sucesso via NodeSource e apt-get"

# --- Cenário 4: Checagem estrita contra instalação de Docker/Compose ---
echo "--- Cenário 4: Garantir ausência total de tentativas de instalação de Docker ---"
if grep -q "apt-get.*docker" "${MOCK_LOG}" || grep -q "apt-get.*docker-compose" "${MOCK_LOG}"; then
  fail "Cenário 4 detectou tentativa indevida de instalar Docker via apt-get"
fi
pass "Cenário 4: Nenhuma tentativa de instalação de Docker/Compose detectada"

# --- Cenário 5: NVM ativo em Node < 24 com versão >= 24 já instalada no NVM ---
echo "--- Cenário 5: NVM com v22 ativa e v26 disponível troca via NVM sem apt-get ---"
: > "${MOCK_LOG}"
NVM_MOCK_DIR="${TMP_TEST_DIR}/nvm"
mkdir -p "${NVM_MOCK_DIR}/versions/node/v22.23.5/bin" "${NVM_MOCK_DIR}/versions/node/v26.13.1/bin"

make_mock "node" '
if [ "${1:-}" = "-v" ]; then
  echo "v22.23.5"
  exit 0
fi
' "${NVM_MOCK_DIR}/versions/node/v22.23.5/bin"

make_mock "node" '
if [ "${1:-}" = "-v" ]; then
  echo "v26.13.1"
  exit 0
fi
if [ "${1:-}" = "-e" ]; then
  echo "pnpm@11.19.0"
  exit 0
fi
' "${NVM_MOCK_DIR}/versions/node/v26.13.1/bin"

cat <<EOF > "${NVM_MOCK_DIR}/nvm.sh"
nvm() {
  if [ "\${1:-}" = "use" ]; then
    local target="\${2:-}"
    export PATH="${NVM_MOCK_DIR}/versions/node/\${target}/bin:\${PATH}"
    return 0
  fi
  return 1
}
EOF

rm -f "${TMP_TEST_DIR}/bin/node"
PATH="${NVM_MOCK_DIR}/versions/node/v22.23.5/bin:${TMP_TEST_DIR}/bin:${TMP_TEST_DIR}/sysbin" \
  BOOTSTRAP_NVM_DIR="${NVM_MOCK_DIR}" \
  bash "${BOOTSTRAP_SCRIPT}" > "${TMP_TEST_DIR}/output_c5.txt" 2>&1 || {
  cat "${TMP_TEST_DIR}/output_c5.txt"
  fail "Cenário 5 falhou na execução"
}

if grep -q "apt-get" "${MOCK_LOG}" || grep -q "curl" "${MOCK_LOG}"; then
  fail "Cenário 5 não deveria chamar apt-get ou curl quando NVM possui >= 24"
fi
if ! grep -q "nvm alias default v26.13.1" "${TMP_TEST_DIR}/output_c5.txt"; then
  fail "Cenário 5 não exibiu orientação de persistência no NVM para o shell do usuário"
fi
pass "Cenário 5: NVM trocou para v26.13.1 sem apt-get e orientou sobre o shell pai"

# --- Cenário 6: Node antigo no PATH sombreando /usr/bin/node >= 24 ---
echo "--- Cenário 6: Node < 24 sombreando system node >= 24 prioriza system node ---"
: > "${MOCK_LOG}"
make_mock "node" '
echo "v22.23.5"
exit 0
' "${TMP_TEST_DIR}/bin"

make_mock "node" '
if [ "${1:-}" = "-v" ]; then
  echo "v24.24.0"
  exit 0
fi
if [ "${1:-}" = "-e" ]; then
  echo "pnpm@11.19.0"
  exit 0
fi
' "${TMP_TEST_DIR}/sysnode"

bash "${BOOTSTRAP_SCRIPT}" > "${TMP_TEST_DIR}/output_c6.txt" 2>&1 || {
  cat "${TMP_TEST_DIR}/output_c6.txt"
  fail "Cenário 6 falhou na execução"
}

if grep -q "apt-get" "${MOCK_LOG}"; then
  fail "Cenário 6 não deveria rodar apt-get quando system node >= 24 já existe"
fi
if ! grep -q "estava na frente de" "${TMP_TEST_DIR}/output_c6.txt"; then
  fail "Cenário 6 não alertou sobre sombreamento no PATH"
fi
pass "Cenário 6: System node >= 24 priorizado quando sombreado por versão antiga"

# --- Cenário 7: apt-get instala Node 24 no sistema enquanto Node antigo continua na frente do PATH ---
echo "--- Cenário 7: Revalidação pós-apt-get supera Node antigo no PATH ---"
: > "${MOCK_LOG}"
rm -f "${TMP_TEST_DIR}/sysnode/node"
make_mock "node" '
echo "v22.23.5"
exit 0
' "${TMP_TEST_DIR}/bin"

make_mock "apt-get" '
if [ "${1:-}" = "install" ]; then
  cat <<EON > "'"${TMP_TEST_DIR}"'/sysnode/node"
#!/usr/bin/env bash
if [ "\${1:-}" = "-v" ]; then
  echo "v24.24.0"
  exit 0
fi
if [ "\${1:-}" = "-e" ]; then
  echo "pnpm@11.19.0"
  exit 0
fi
EON
  chmod +x "'"${TMP_TEST_DIR}"'/sysnode/node"
fi
exit 0
'

bash "${BOOTSTRAP_SCRIPT}" > "${TMP_TEST_DIR}/output_c7.txt" 2>&1 || {
  cat "${TMP_TEST_DIR}/output_c7.txt"
  fail "Cenário 7 falhou na revalidação pós-instalação"
}
if ! grep -q "Node.js v24.24.0 instalado com sucesso" "${TMP_TEST_DIR}/output_c7.txt"; then
  fail "Cenário 7 não confirmou a instalação do Node v24.24.0 do sistema"
fi
pass "Cenário 7: Revalidação pós-apt-get detecta e prioriza o Node 24 instalado no sistema"

# --- Cenário 8: Corepack em diretório sem permissão de escrita usa --install-directory ---
echo "--- Cenário 8: Corepack em diretório somente-leitura usa --install-directory ---"
: > "${MOCK_LOG}"
RO_BIN="${TMP_TEST_DIR}/ro-bin"
mkdir -p "${RO_BIN}"
make_mock "corepack" '
echo "corepack $*"
exit 0
' "${RO_BIN}"
chmod 555 "${RO_BIN}"

rm -f "${TMP_TEST_DIR}/bin/corepack"
make_mock "node" '
if [ "${1:-}" = "-v" ]; then
  echo "v24.24.0"
  exit 0
fi
if [ "${1:-}" = "-e" ]; then
  echo "pnpm@11.19.0"
  exit 0
fi
' "${TMP_TEST_DIR}/bin"

PATH="${TMP_TEST_DIR}/bin:${RO_BIN}:${TMP_TEST_DIR}/sysbin" \
  bash "${BOOTSTRAP_SCRIPT}" > "${TMP_TEST_DIR}/output_c8.txt" 2>&1 || {
  cat "${TMP_TEST_DIR}/output_c8.txt"
  fail "Cenário 8 falhou na execução"
}

if ! grep -q "corepack enable --install-directory ${TMP_TEST_DIR}/user-bin" "${MOCK_LOG}"; then
  fail "Cenário 8 não passou --install-directory para corepack enable em diretório não gravável"
fi
pass "Cenário 8: Corepack ativado em diretório gravável do usuário quando binário está em pasta protegida"

echo "=== Todos os testes do test-bootstrap-dev.sh foram aprovados com sucesso! ==="
