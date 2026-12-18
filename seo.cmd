@echo off
setlocal
set "PROJECT_ROOT=%~dp0"
set "CLI=%PROJECT_ROOT%.venv\Scripts\seo-workbench.exe"

pushd "%PROJECT_ROOT%" >nul
if exist "%CLI%" (
  "%CLI%" %*
  set "RC=%ERRORLEVEL%"
  popd >nul
  exit /b %RC%
)

where uv >nul 2>nul
if %ERRORLEVEL%==0 (
  uv run seo-workbench %*
  set "RC=%ERRORLEVEL%"
  popd >nul
  exit /b %RC%
)

echo seo-workbench is not installed. Follow %PROJECT_ROOT%docs\reference\setup.md first. 1>&2
popd >nul
exit /b 1
