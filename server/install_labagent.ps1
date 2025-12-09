param(
  [string]$ServiceName = "LabAgent",
  [string]$SourceDir = ".",
  [string]$AgentDir = "C:\LabAgent",
  [string]$PythonwPath = $null,
  [string]$NssmPath = $null,
  [switch]$AddDefenderExclusion = $false,
  [switch]$AutoPCID = $false
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Resolve-NSSM {
  param([string]$NssmPath)
  if ($NssmPath) {
    $p = Resolve-Path $NssmPath -ErrorAction Stop
    return $p.Path
  }
  $cmd = Get-Command nssm.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  throw "nssm.exe tidak ditemukan. Isi -NssmPath `"C:\tools\nssm\nssm.exe`" atau tambahkan ke PATH."
}

function Resolve-Pythonw {
  param([string]$PythonwPath)
  if ($PythonwPath) {
    $p = Resolve-Path $PythonwPath -ErrorAction Stop
    return $p.Path
  }
  $cmd = Get-Command pythonw.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $py = Get-Command py.exe -ErrorAction SilentlyContinue
  if ($py) {
    try {
      $list = & $py.Source -0p 2>$null
      if ($list) {
        $first = ($list -split "`n")[0].Trim()
        if (Test-Path $first) {
          $dir = Split-Path $first
          $pyw = Join-Path $dir "pythonw.exe"
          if (Test-Path $pyw) { return $pyw }
        }
      }
    } catch {}
  }
  throw "pythonw.exe tidak ditemukan. Isi -PythonwPath `"C:\Python311\pythonw.exe`" atau tambahkan Python ke PATH."
}

function Copy-AgentFiles {
  param($SourceDir, $AgentDir)
  New-Item -ItemType Directory -Force -Path $AgentDir | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $AgentDir "logs") | Out-Null

  $files = @("pc_agent.py","config.ini")
  foreach ($f in $files) {
    $src = Join-Path $SourceDir $f
    if (-not (Test-Path $src)) { throw "File '$f' tidak ditemukan di $SourceDir" }
    Copy-Item -Force $src -Destination $AgentDir
  }
}

function Harden-Permissions {
  param($AgentDir)
  try {
    icacls $AgentDir /inheritance:r | Out-Null
    icacls $AgentDir /grant:r "Administrators:(OI)(CI)(F)" "SYSTEM:(OI)(CI)(F)" "Users:(OI)(CI)(RX)" | Out-Null
  } catch {
    Write-Warning "Gagal set permission via icacls: $_"
  }
}

function Maybe-AutoPCID {
  param($ConfigPath, [switch]$AutoPCID)
  if (-not $AutoPCID) { return }
  if (-not (Test-Path $ConfigPath)) { return }
  $raw = Get-Content $ConfigPath -Raw
  if ($raw -match '(?im)^\s*PC_ID\s*=\s*(HOSTNAME|AUTO|\s*)$') {
    $hn = $env:COMPUTERNAME
    $new = [regex]::Replace($raw,'(?im)^\s*PC_ID\s*=\s*(HOSTNAME|AUTO|\s*)$',"PC_ID=$hn")
    Set-Content -Path $ConfigPath -Value $new -Encoding UTF8
    Write-Host "PC_ID di config.ini di-set otomatis ke '$hn'." -ForegroundColor Yellow
  }
}

function Install-Service {
  param($ServiceName, $AgentDir, $Pythonw, $Nssm)
  & $Nssm install $ServiceName $Pythonw (Join-Path $AgentDir "pc_agent.py")
  & $Nssm set $ServiceName AppDirectory $AgentDir
  & $Nssm set $ServiceName Start SERVICE_AUTO_START
  & $Nssm set $ServiceName AppStdout (Join-Path $AgentDir "logs\agent.out.log")
  & $Nssm set $ServiceName AppStderr (Join-Path $AgentDir "logs\agent.err.log")
  & $Nssm set $ServiceName AppRestartDelay 5000
  & $Nssm set $ServiceName AppThrottle 1500
  # Recovery: restart up to 3 times, reset counter after 60s
  sc.exe failure $ServiceName reset= 60 actions= restart/5000/restart/5000/restart/5000 | Out-Null
  & $Nssm start $ServiceName | Out-Null
}

# ---- MAIN ----
Write-Host "=== Instalasi LabAgent (Windows Service via NSSM) ===" -ForegroundColor Cyan
$NSSM = Resolve-NSSM -NssmPath $NssmPath
$PYW  = Resolve-Pythonw -PythonwPath $PythonwPath

Copy-AgentFiles -SourceDir $SourceDir -AgentDir $AgentDir
Harden-Permissions -AgentDir $AgentDir
Maybe-AutoPCID -ConfigPath (Join-Path $AgentDir "config.ini") -AutoPCID:$AutoPCID

if ($AddDefenderExclusion) {
  try {
    Add-MpPreference -ExclusionPath $AgentDir
    Write-Host "Windows Defender exclusion ditambahkan: $AgentDir"
  } catch {
    Write-Warning "Gagal set Defender exclusion (butuh admin/policy)."
  }
}

Install-Service -ServiceName $ServiceName -AgentDir $AgentDir -Pythonw $PYW -Nssm $NSSM

Start-Sleep -Seconds 1
sc.exe query $ServiceName
Write-Host "`nSelesai. Service '$ServiceName' terpasang & berjalan." -ForegroundColor Green
Write-Host "Lokasi file: $AgentDir"
Write-Host "Log: $AgentDir\logs\agent.out.log / agent.err.log"
