<#
.SYNOPSIS
    Bootstrap do ambiente de desenvolvimento local para Windows (PowerShell).
.DESCRIPTION
    Verifica e provisiona Node.js >= 24 (suportando NVM, desambiguação de PATH e winget),
    ativa Corepack/pnpm no pin do projeto (com fallback gravável sem exigir Admin)
    e diagnostica Docker/Compose sem instalar ferramentas adicionais.
#>

[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ProjectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $ProjectRoot

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "🚀 LAUF - Bootstrap do Ambiente de Desenvolvimento (Windows)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$script:ShadowedNodeWarning = ""
$script:NvmShellHint = ""
$script:UserBinAddedHint = ""

function Parse-NodeMajorVersion {
    param([string]$RawVersion)
    if ($RawVersion -match '^v?(\d+)') {
        return [int]$Matches[1]
    }
    return 0
}

function Get-NodeMajorVersion {
    if (Get-Command node -ErrorAction SilentlyContinue) {
        $rawVersion = & node -v 2>$null
        return (Parse-NodeMajorVersion -RawVersion $rawVersion)
    }
    return 0
}

function Prepend-PathDirectory {
    param([string]$Directory)
    if ([string]::IsNullOrWhiteSpace($Directory) -or -not (Test-Path $Directory)) {
        return
    }
    $normalized = $Directory.TrimEnd('\')
    $entries = @($env:Path -split ';' | Where-Object {
        -not [string]::IsNullOrWhiteSpace($_) -and ($_.TrimEnd('\') -ine $normalized)
    })
    $env:Path = (@($Directory) + $entries) -join ";"
}

function Refresh-ProcessPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", [System.EnvironmentVariableTarget]::Machine)
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", [System.EnvironmentVariableTarget]::User)
    $parts = @(
        @($userPath -split ';') + @($machinePath -split ';') |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    )
    $env:Path = $parts -join ";"
}

function Test-DirectoryWritable {
    param([string]$Directory)
    if ([string]::IsNullOrWhiteSpace($Directory) -or -not (Test-Path $Directory)) {
        return $false
    }
    $probe = Join-Path $Directory ".lauf-write-test-$PID.tmp"
    try {
        [System.IO.File]::WriteAllText($probe, "")
        Remove-Item $probe -Force -ErrorAction SilentlyContinue
        return $true
    }
    catch {
        return $false
    }
}

function Find-SystemNode24Directory {
    $candidates = @()
    if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
        $candidates += (Join-Path $env:ProgramFiles "nodejs")
    }
    if (-not [string]::IsNullOrWhiteSpace(${env:ProgramFiles(x86)})) {
        $candidates += (Join-Path ${env:ProgramFiles(x86)} "nodejs")
    }
    if (-not [string]::IsNullOrWhiteSpace($env:LocalAppData)) {
        $candidates += (Join-Path $env:LocalAppData "Programs\nodejs")
    }

    foreach ($dir in $candidates) {
        $nodeExe = Join-Path $dir "node.exe"
        if (Test-Path $nodeExe) {
            try {
                $rawVer = & $nodeExe -v 2>$null
                if ((Parse-NodeMajorVersion -RawVersion $rawVer) -ge 24) {
                    return $dir
                }
            }
            catch {
                # Ignora binário inválido
            }
        }
    }
    return $null
}

function Try-UseSystemNode24 {
    $oldNodeCmd = Get-Command node -ErrorAction SilentlyContinue
    $oldNodeSource = if ($oldNodeCmd) { $oldNodeCmd.Source } else { "" }
    $oldNodeVer = if ($oldNodeCmd) { (& node -v 2>$null) } else { "nenhuma" }

    $sysNodeDir = Find-SystemNode24Directory
    if ([string]::IsNullOrWhiteSpace($sysNodeDir)) {
        return $false
    }

    Prepend-PathDirectory -Directory $sysNodeDir
    if ((Get-NodeMajorVersion) -ge 24) {
        $targetExe = Join-Path $sysNodeDir "node.exe"
        $currentVer = & node -v
        if ($oldNodeSource -and ($oldNodeSource -ine $targetExe)) {
            $script:ShadowedNodeWarning = "O binário '$oldNodeSource' ($oldNodeVer) estava na frente de '$targetExe' ($currentVer) no seu PATH."
            Write-Host "⚠ $script:ShadowedNodeWarning" -ForegroundColor Yellow
            Write-Host "  Usando '$targetExe' ($currentVer) durante este bootstrap." -ForegroundColor Yellow
        }
        else {
            Write-Host "✔ Node.js compatível detectado em '$sysNodeDir': $currentVer (>= 24)" -ForegroundColor Green
        }
        return $true
    }
    return $false
}

function Try-ActivateNvmNode {
    if (-not (Get-Command nvm -ErrorAction SilentlyContinue)) {
        return $false
    }

    $currentNodeCmd = Get-Command node -ErrorAction SilentlyContinue
    $currentNodeSource = if ($currentNodeCmd) { $currentNodeCmd.Source } else { "" }
    $nvmHome = $env:NVM_HOME
    $nvmSymlink = $env:NVM_SYMLINK
    $currentIsNvm = $false

    if ($currentNodeSource) {
        if (($nvmHome -and $currentNodeSource.StartsWith($nvmHome, [System.StringComparison]::OrdinalIgnoreCase)) -or
            ($nvmSymlink -and $currentNodeSource.StartsWith($nvmSymlink, [System.StringComparison]::OrdinalIgnoreCase))) {
            $currentIsNvm = $true
        }
    }

    if (-not $currentIsNvm -and $currentNodeSource) {
        return $false
    }

    $best24 = $null
    $bestAny = $null
    $best24Ver = [version]"0.0.0"
    $bestAnyVer = [version]"0.0.0"

    $nvmList = & nvm list 2>$null
    foreach ($line in @($nvmList)) {
        if ($line -match 'v?(\d+\.\d+\.\d+)') {
            $verStr = $Matches[1]
            $parsed = [version]$verStr
            if ($parsed.Major -eq 24 -and $parsed -gt $best24Ver) {
                $best24 = $verStr
                $best24Ver = $parsed
            }
            if ($parsed.Major -ge 24 -and $parsed -gt $bestAnyVer) {
                $bestAny = $verStr
                $bestAnyVer = $parsed
            }
        }
    }

    $targetVer = if ($best24) { $best24 } else { $bestAny }
    if (-not $targetVer -and $currentIsNvm) {
        Write-Host "ℹ NVM detectado sem versão >= 24 instalada. Instalando Node.js 24 LTS via NVM..." -ForegroundColor Yellow
        $global:LASTEXITCODE = 0
        & nvm install 24
        if ($LASTEXITCODE -eq 0) {
            $targetVer = "24"
        }
    }

    if ($targetVer) {
        $global:LASTEXITCODE = 0
        & nvm use $targetVer
        if ($LASTEXITCODE -eq 0) {
            Refresh-ProcessPath
            if ((Get-NodeMajorVersion) -ge 24) {
                $script:NvmShellHint = "nvm use $targetVer"
                Write-Host "✔ Node.js $(& node -v) ativado via NVM." -ForegroundColor Green
                return $true
            }
        }
    }

    return $false
}

# 1. Verificação do Node.js
$nodeMajor = Get-NodeMajorVersion

if ($nodeMajor -ge 24) {
    $currentNodeVersion = & node -v
    Write-Host "✔ Node.js compatível detectado: $currentNodeVersion (>= 24)" -ForegroundColor Green
}
else {
    if ($nodeMajor -eq 0) {
        Write-Host "ℹ Node.js não foi encontrado no sistema." -ForegroundColor Yellow
    }
    else {
        $currentNodeVersion = & node -v
        Write-Host "⚠ Node.js $currentNodeVersion está abaixo da versão mínima exigida (>= 24)." -ForegroundColor Yellow
    }

    if (Try-ActivateNvmNode) {
        $nodeMajor = Get-NodeMajorVersion
    }
    elseif (Try-UseSystemNode24) {
        $nodeMajor = Get-NodeMajorVersion
    }
}

if ($nodeMajor -lt 24) {
    Write-Host "Iniciando provisionamento do Node.js 24 LTS via winget..." -ForegroundColor Cyan

    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Write-Host "🚨 ERRO: O gerenciador 'winget' (Windows Package Manager) não foi encontrado no sistema." -ForegroundColor Red
        Write-Host "Para continuar, instale o App Installer da Microsoft Store ou instale o Node.js >= 24 manualmente." -ForegroundColor Red
        Write-Host "Download oficial do Node.js: https://nodejs.org/" -ForegroundColor Red
        exit 1
    }

    Write-Host "Executando: winget install --id OpenJS.NodeJS.LTS --exact..." -ForegroundColor Cyan
    & winget install --id OpenJS.NodeJS.LTS --exact --accept-package-agreements --accept-source-agreements

    # Atualiza o PATH da sessão atual e desambigua se houver versão antiga na frente
    Refresh-ProcessPath

    $newNodeMajor = Get-NodeMajorVersion
    if ($newNodeMajor -lt 24) {
        [void](Try-UseSystemNode24)
        $newNodeMajor = Get-NodeMajorVersion
    }

    if ($newNodeMajor -lt 24) {
        Write-Host "⚠ Node.js >= 24 foi instalado, mas ainda não está acessível na sessão atual do terminal." -ForegroundColor Yellow
        Write-Host "Por favor, feche este terminal, abra um novo PowerShell e execute este script novamente." -ForegroundColor Yellow
        exit 1
    }

    $newNodeVersion = & node -v
    Write-Host "✔ Node.js $newNodeVersion provisionado com sucesso." -ForegroundColor Green
}

# 2. Ativação e configuração do Corepack e pnpm
Write-Host "Verificando Corepack..." -ForegroundColor Cyan
if (-not (Get-Command corepack -ErrorAction SilentlyContinue)) {
    Write-Host "Corepack ausente no runtime Node atual. Instalando versão aprovada (corepack@0.36.0)..." -ForegroundColor Yellow
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    $nodeDir = if ($nodeCmd) { Split-Path $nodeCmd.Source -Parent } else { "" }
    if (Test-DirectoryWritable -Directory $nodeDir) {
        $global:LASTEXITCODE = 0
        & npm install -g corepack@0.36.0
    }
    else {
        $userNpmPrefix = Join-Path $env:APPDATA "npm"
        if (-not (Test-Path $userNpmPrefix)) {
            New-Item -ItemType Directory -Path $userNpmPrefix -Force | Out-Null
        }
        $global:LASTEXITCODE = 0
        & npm install -g --prefix $userNpmPrefix corepack@0.36.0
        Prepend-PathDirectory -Directory $userNpmPrefix
        $script:UserBinAddedHint = $userNpmPrefix
    }
    if ($LASTEXITCODE -ne 0) {
        Write-Host "🚨 ERRO: Falha ao instalar corepack@0.36.0." -ForegroundColor Red
        exit 1
    }
}

Write-Host "Ativando Corepack..." -ForegroundColor Cyan
$corepackCmd = Get-Command corepack -ErrorAction SilentlyContinue
$corepackDir = if ($corepackCmd) { Split-Path $corepackCmd.Source -Parent } else { "" }
if (Test-DirectoryWritable -Directory $corepackDir) {
    $global:LASTEXITCODE = 0
    & corepack enable
}
else {
    $userCorepackBin = Join-Path $env:USERPROFILE ".local\bin"
    if (-not (Test-Path $userCorepackBin)) {
        New-Item -ItemType Directory -Path $userCorepackBin -Force | Out-Null
    }
    Prepend-PathDirectory -Directory $userCorepackBin
    $global:LASTEXITCODE = 0
    & corepack enable --install-directory $userCorepackBin
    $script:UserBinAddedHint = $userCorepackBin
}
if ($LASTEXITCODE -ne 0) {
    Write-Host "🚨 ERRO: Falha ao ativar o Corepack." -ForegroundColor Red
    exit 1
}

$packagePin = ""
$packageJsonPath = Join-Path $ProjectRoot "package.json"
if (Test-Path $packageJsonPath) {
    try {
        $packageJson = Get-Content $packageJsonPath -Raw | ConvertFrom-Json
        $packagePin = $packageJson.packageManager
    }
    catch {
        # Fallback silencioso
    }
}

if ($packagePin -and $packagePin -match '^pnpm@') {
    Write-Host "Configurando pin oficial do gerenciador ($packagePin)..." -ForegroundColor Cyan
    $global:LASTEXITCODE = 0
    & corepack prepare "$packagePin" --activate
    if ($LASTEXITCODE -ne 0) {
        Write-Host "🚨 ERRO: Falha ao preparar '$packagePin' via Corepack." -ForegroundColor Red
        exit 1
    }
}
else {
    Write-Host "⚠ Pin do packageManager não encontrado em package.json. Usando pnpm existente." -ForegroundColor Yellow
}

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    Write-Host "🚨 ERRO: pnpm não está acessível no PATH mesmo após ativação do Corepack." -ForegroundColor Red
    exit 1
}

$pnpmVersion = & pnpm -v
Write-Host "✔ pnpm operacional: v$pnpmVersion" -ForegroundColor Green

# 3. Diagnóstico de Docker e Docker Compose (orientação apenas - sem instalação)
Write-Host "----------------------------------------------------------"
Write-Host "🔍 Diagnóstico de Contêineres (PostgreSQL Local)" -ForegroundColor Cyan
if (Get-Command docker -ErrorAction SilentlyContinue) {
    $dockerVer = & docker --version
    Write-Host "✔ Docker detectado: $dockerVer" -ForegroundColor Green

    $composeVer = & docker compose version 2>$null
    if ($LASTEXITCODE -eq 0 -and $composeVer) {
        Write-Host "✔ Docker Compose detectado: $composeVer" -ForegroundColor Green
    }
    else {
        Write-Host "⚠ Docker Compose não encontrado." -ForegroundColor Yellow
        Write-Host "  Para subir o banco local com 'docker compose up -d postgres', certifique-se de habilitar o Docker Compose no Docker Desktop." -ForegroundColor Yellow
    }
}
else {
    Write-Host "⚠ Docker não encontrado no PATH." -ForegroundColor Yellow
    Write-Host "  O Docker Desktop é necessário para executar o banco de dados PostgreSQL localmente no Windows." -ForegroundColor Yellow
    Write-Host "  Instalação do Docker Desktop: https://docs.docker.com/desktop/setup/install/windows-install/" -ForegroundColor Yellow
}

# 4. Instalação das dependências do monorepo
Write-Host "----------------------------------------------------------"
Write-Host "📦 Instalando dependências do projeto com pnpm..." -ForegroundColor Cyan
$global:LASTEXITCODE = 0
& pnpm install
if ($LASTEXITCODE -ne 0) {
    Write-Host "🚨 ERRO: 'pnpm install' falhou (código $LASTEXITCODE)." -ForegroundColor Red
    exit $LASTEXITCODE
}

Write-Host "==========================================================" -ForegroundColor Green
Write-Host "✅ Bootstrap de desenvolvimento concluído com sucesso!" -ForegroundColor Green
if ($script:ShadowedNodeWarning) {
    Write-Host ""
    Write-Host "⚠ ATENÇÃO (PATH): $script:ShadowedNodeWarning" -ForegroundColor Yellow
    Write-Host "  Remova ou atualize essa versão antiga no PATH (ou via nvm) antes de rodar 'pnpm dev'." -ForegroundColor Yellow
}
if ($script:NvmShellHint) {
    Write-Host ""
    Write-Host "⚠ ATENÇÃO (NVM): Caso o seu terminal volte à versão antiga, execute: $script:NvmShellHint" -ForegroundColor Yellow
}
if ($script:UserBinAddedHint) {
    $persistedUserPath = [System.Environment]::GetEnvironmentVariable("Path", [System.Environment]::GetEnvironmentVariable("User"))
    if (-not ($persistedUserPath -and $persistedUserPath.Contains($script:UserBinAddedHint))) {
        Write-Host ""
        Write-Host "⚠ ATENÇÃO (PATH): Adicione '$script:UserBinAddedHint' ao PATH de Usuário do Windows se 'pnpm' não for encontrado em novos terminais." -ForegroundColor Yellow
    }
}
Write-Host "   Para iniciar o desenvolvimento:" -ForegroundColor Green
Write-Host "     1. Suba o banco: docker compose up -d postgres" -ForegroundColor Green
Write-Host "     2. Aplique migrações: pnpm db:migrate" -ForegroundColor Green
Write-Host "     3. Popule dados: pnpm db:seed" -ForegroundColor Green
Write-Host "     4. Inicie o servidor: pnpm dev" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
exit 0
