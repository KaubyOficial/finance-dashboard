# Headless daily sync entrypoint (called by Task Scheduler). Runs a full
# incremental sync, then a rotating backup. Logs land in server/data/sync-log/.
$ErrorActionPreference = 'Stop'
$serverDir = Split-Path -Parent $PSScriptRoot   # ...\finance-dashboard\server
Set-Location $serverDir

$logDir = Join-Path $serverDir 'data\sync-log'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
try { [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false) } catch { }  # node writes UTF-8
$stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
$log = Join-Path $logDir "task-$stamp.log"

"[$(Get-Date -Format o)] iniciando sync agendado" | Out-File -FilePath $log -Encoding utf8

# Windows PowerShell 5.1 turns any stderr line of a native program into an error, and with 'Stop' a harmless node
# warning (e.g. the experimental SQLite one) would abort the sync. Only the exit code says whether a step failed.
function Invoke-NodeStep([string]$script) {
  $ErrorActionPreference = 'Continue'
  & node $script 2>&1 | ForEach-Object {
    if ($_ -is [System.Management.Automation.ErrorRecord]) { $_.Exception.Message } else { "$_" }
  } | Out-File -FilePath $log -Append -Encoding utf8
  return $LASTEXITCODE
}

try {
  $syncCode = Invoke-NodeStep 'scripts/sync-all.js'
  $backupCode = Invoke-NodeStep 'scripts/backup.js'   # runs even if the sync failed
  if ($syncCode -ne 0 -or $backupCode -ne 0) {
    throw "sync saiu com codigo $syncCode, backup com codigo $backupCode"
  }
  "[$(Get-Date -Format o)] concluido" | Out-File -FilePath $log -Append -Encoding utf8
} catch {
  "[$(Get-Date -Format o)] ERRO: $($_.Exception.Message)" | Out-File -FilePath $log -Append -Encoding utf8
  exit 1
}
