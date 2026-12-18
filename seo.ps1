$ErrorActionPreference = "Stop"
$ProjectRoot = $PSScriptRoot
$Cli = Join-Path $ProjectRoot ".venv\Scripts\seo-workbench.exe"

Push-Location $ProjectRoot
try {
  if (Test-Path $Cli) {
    & $Cli @args
    exit $LASTEXITCODE
  }
  if (Get-Command uv -ErrorAction SilentlyContinue) {
    & uv run seo-workbench @args
    exit $LASTEXITCODE
  }
  [Console]::Error.WriteLine("seo-workbench is not installed. Follow $ProjectRoot\docs\reference\setup.md first.")
  exit 1
}
finally {
  Pop-Location
}
