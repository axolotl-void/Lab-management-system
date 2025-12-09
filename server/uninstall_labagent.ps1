param(
  [string]$ServiceName = "LabAgent",
  [string]$AgentDir = "C:\LabAgent",
  [switch]$KeepFiles = $false
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Continue"

function Resolve-NSSM {
  $cmd = Get-Command nssm.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

Write-Host "=== Uninstall $ServiceName ===" -ForegroundColor Cyan
$nssm = Resolve-NSSM

try {
  if ($nssm) {
    & $nssm stop $ServiceName 2>$null | Out-Null
    Start-Sleep -Seconds 1
    & $nssm remove $ServiceName confirm 2>$null | Out-Null
  } else {
    Write-Warning "nssm.exe tidak ditemukan. Coba pakai sc.exe (fallback)."
    sc.exe stop $ServiceName 2>$null | Out-Null
    Start-Sleep -Seconds 1
    sc.exe delete $ServiceName 2>$null | Out-Null
  }
} catch {
  Write-Warning "Gagal menghapus service: $_"
}

if (-not $KeepFiles) {
  try {
    Remove-Item -Recurse -Force $AgentDir
    Write-Host "Folder dihapus: $AgentDir"
  } catch {
    Write-Warning "Gagal menghapus folder $AgentDir: $_"
  }
}

Write-Host "Uninstall selesai." -ForegroundColor Green
