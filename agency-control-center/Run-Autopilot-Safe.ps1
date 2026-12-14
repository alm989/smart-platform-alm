# Guarded autopilot: local tests + plan (optional Grok if configured)
$ErrorActionPreference = 'Stop'
$Acc = $PSScriptRoot
Set-Location $Acc

Write-Host '=== Guarded Autopilot ===' -ForegroundColor Cyan
python -c @"
from agency_core.autopilot import Autopilot
import json
from pathlib import Path
s = json.loads(Path('data/settings.json').read_text(encoding='utf-8'))
ap = Autopilot(s)
print(json.dumps(ap.status(), ensure_ascii=False, indent=2))
print('--- CYCLE ---')
print(json.dumps(ap.cycle(), ensure_ascii=False, indent=2))
"@

if ($LASTEXITCODE -ne 0) {
  Write-Host 'If python package path fails, run from agency-control-center with PYTHONPATH=.' -ForegroundColor Yellow
  $env:PYTHONPATH = $Acc
  python -c "from agency_core.autopilot import Autopilot; import json; from pathlib import Path; s=json.loads(Path(r'$Acc\data\settings.json').read_text(encoding='utf-8')); print(json.dumps(Autopilot(s).cycle(), ensure_ascii=False, indent=2))"
}
