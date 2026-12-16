<#
  ReLISA MRV backend (relisamrv_backend): one-time setup on Windows (PowerShell).
  Run from the backend folder:   powershell -ExecutionPolicy Bypass -File .\setup_windows.ps1
  It puts the virtual environment and pip's temporary files on drive E: so drive C: does not fill up.
  Needs: Python 3.11, OSGeo4W (GDAL/GEOS) in C:\OSGeo4W, PostgreSQL with PostGIS.
#>
param(
  [string]$Venv = "E:\envs\relisa_mrv",
  [string]$TempDir = "E:\pip-tmp",
  [string]$Python = "python"
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
$env:TMP = $TempDir; $env:TEMP = $TempDir; $env:PIP_CACHE_DIR = Join-Path $TempDir "cache"

if (-not (Test-Path "$Venv\Scripts\python.exe")) {
  Write-Host "Creating virtual environment in $Venv"
  & $Python -m venv $Venv
}
$py = "$Venv\Scripts\python.exe"
& $py -m pip install --upgrade pip
& $py -m pip install --no-cache-dir -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw "pip install failed. Check free space on drive E: and drive C:." }

if (-not (Test-Path ".env")) {
  Copy-Item "env_template.txt" ".env"
  Write-Host ""
  Write-Host "Created backend\.env. Open it, set POSTGRES_PASSWORD (and the user if not postgres), then run this script again."
  exit 0
}

& $py manage.py check
if ($LASTEXITCODE -ne 0) { throw "Django check failed; see the message above." }
& $py manage.py migrate
& $py manage.py seed_demo
Write-Host ""
Write-Host "Backend ready. Start it with:"
Write-Host "  $py manage.py runserver"
Write-Host "Then in another window, in the frontend folder:  npm install  and  npm run dev"
Write-Host "Open http://localhost:5173  (demo login admin / admin12345; change it before real use)"
