# smoke-orchestrator.ps1
param(
  [string]$Base = 'http://127.0.0.1:8787',
  [string]$User = 'admin',
  [string]$Pass = 'Admin@12345',
  [string]$Pin = '1234'
)
$ErrorActionPreference = 'Stop'
Write-Host "=== SMOKE Orchestrator @ $Base ==="

$h = Invoke-RestMethod "$Base/api/health"
Write-Host ("health ok=" + $h.ok + " version=" + $h.version)

$loginBody = @{ user = $User; pass = $Pass; pin = $Pin } | ConvertTo-Json
try {
  $login = Invoke-RestMethod "$Base/api/auth/login" -Method POST -Body $loginBody -ContentType 'application/json'
} catch {
  Write-Host 'LOGIN FAILED - set -Pass/-Pin to your real credentials'
  throw
}
$token = $login.token
if (-not $token) { throw 'No JWT in login response' }
$headers = @{ Authorization = "Bearer $token" }
Write-Host 'login OK'

$st = Invoke-RestMethod "$Base/api/orchestrator/status" -Headers $headers
$n = if ($st.agents) { $st.agents.Count } else { 0 }
Write-Host ("agents=" + $n + " pending=" + $st.pendingConfirmations)
if ($n -lt 1) { throw 'No agents registered' }

$body = @{ text = 'گزارش مالی ماه جاری را بده' } | ConvertTo-Json -Compress
$rep = Invoke-RestMethod "$Base/api/orchestrator/request" -Method POST -Headers $headers -Body $body -ContentType 'application/json; charset=utf-8'
Write-Host ("report type=" + $rep.type)

$body2 = @{ text = 'یک هزینه ۱۰۰ هزار تومانی برای تست دود ثبت کن' } | ConvertTo-Json -Compress
$ex = Invoke-RestMethod "$Base/api/orchestrator/request" -Method POST -Headers $headers -Body $body2 -ContentType 'application/json; charset=utf-8'
Write-Host ("expense type=" + $ex.type)
if ($ex.type -eq 'confirmation_required' -and $ex.token) {
  $cb = @{ token = $ex.token; approved = $true; userId = $User } | ConvertTo-Json -Compress
  $fin = Invoke-RestMethod "$Base/api/orchestrator/confirm" -Method POST -Headers $headers -Body $cb -ContentType 'application/json; charset=utf-8'
  Write-Host ("confirm type=" + $fin.type + " msg=" + $fin.message)
}

$exp = Invoke-RestMethod "$Base/api/orchestrator/expenses" -Headers $headers
Write-Host ("expenses total=" + $exp.total)
Write-Host '=== SMOKE PASS ==='
