# Sync-Orchestrator-Full.ps1
# دانلود یکجای orchestrator-core از GitHub (شاخه main)
# اجرا از ریشه پروژه:  powershell -ExecutionPolicy Bypass -File .\Sync-Orchestrator-Full.ps1

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not (Test-Path (Join-Path $Root 'orchestrator-core'))) {
  $Root = Get-Location
}
Set-Location $Root

$Base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$Files = @(
  'orchestrator-core/index.js',
  'orchestrator-core/src/agents/BaseAgent.js',
  'orchestrator-core/src/agents/AccountingAgent.js',
  'orchestrator-core/src/agents/AccountingJournalMixin.js',
  'orchestrator-core/src/agents/InvoiceAgent.js',
  'orchestrator-core/src/agents/TaxComplianceAgent.js',
  'orchestrator-core/src/agents/CashFlowAgent.js',
  'orchestrator-core/src/agents/ReportAgent.js',
  'orchestrator-core/src/agents/DocumentAgent.js',
  'orchestrator-core/src/agents/ApprovalAgent.js',
  'orchestrator-core/src/agents/InventoryAgent.js',
  'orchestrator-core/src/agents/PayrollAgent.js',
  'orchestrator-core/src/agents/AuditAgent.js',
  'orchestrator-core/src/agents/NotificationAgent.js',
  'orchestrator-core/src/agents/CustomerAgent.js',
  'orchestrator-core/src/agents/PurchaseAgent.js',
  'orchestrator-core/src/agents/LegalAgent.js',
  'orchestrator-core/src/agents/BankAgent.js',
  'orchestrator-core/src/agents/AgentRegistry.js',
  'orchestrator-core/src/orchestrator/AgentRegistry.js',
  'orchestrator-core/src/orchestrator/DecisionEngine.js',
  'orchestrator-core/src/orchestrator/Orchestrator.js',
  'orchestrator-core/src/orchestrator/ConfirmationManager.js',
  'orchestrator-core/src/orchestrator/AuditLogger.js'
)

function Ensure-Dir($path) {
  $dir = Split-Path -Parent $path
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
}

$ok = 0; $fail = 0
foreach ($rel in $Files) {
  $url = "$Base/$rel"
  $out = Join-Path $Root ($rel -replace '/', '\')
  try {
    Ensure-Dir $out
    Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing
    Write-Host "OK  $rel"
    $ok++
  } catch {
    Write-Host "SKIP/FAIL $rel  $($_.Exception.Message)"
    $fail++
  }
}

# کپی Registry به مسیر orchestrator اگر فقط در agents باشد
$srcReg = Join-Path $Root 'orchestrator-core\src\agents\AgentRegistry.js'
$dstReg = Join-Path $Root 'orchestrator-core\src\orchestrator\AgentRegistry.js'
if ((Test-Path $srcReg) -and -not (Test-Path $dstReg)) {
  Copy-Item $srcReg $dstReg -Force
  Write-Host 'Copied AgentRegistry to orchestrator/'
}

Write-Host ""
Write-Host "Downloaded OK=$ok  Fail/Skip=$fail"
Write-Host "Test: node -e `"require('./orchestrator-core'); console.log('OK')`""
