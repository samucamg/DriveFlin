# DriveFlin Auto-Installer - atalho para Windows (PowerShell 5.1+ ou 7+).
# Uso: powershell -ExecutionPolicy Bypass -File .\install.ps1 [--dry-run] [--dir <pasta>] [--lang en]
$ErrorActionPreference = 'Stop'
$MinNode = 18

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    Write-Host "Node.js $MinNode+ nao encontrado. Instale a versao LTS em https://nodejs.org e rode este script de novo."
    exit 1
}

$version = (& node -p "process.versions.node").Trim()
$major = [int]($version.Split('.')[0])
if ($major -lt $MinNode) {
    Write-Host "Node.js $MinNode+ e necessario (encontrado $version). Atualize em https://nodejs.org"
    exit 1
}

$setup = Join-Path $PSScriptRoot 'driveflin-setup.mjs'
& node $setup @args
exit $LASTEXITCODE
