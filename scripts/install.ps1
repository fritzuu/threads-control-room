$ErrorActionPreference = "Stop"

$RepoUrl = if ($env:THREADS_REPO_URL) { $env:THREADS_REPO_URL } else { "https://github.com/fritzuu/threads-control-room.git" }
$PluginDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\threads-control-room"

Write-Host "Installing Threads Control Room plugin for Google Antigravity..."

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js (>=18) is required. Install it from https://nodejs.org/"
  exit 1
}

$ParentDir = Split-Path -Parent $PluginDir
if (-not (Test-Path $ParentDir)) {
  New-Item -ItemType Directory -Path $ParentDir -Force | Out-Null
}

if (Test-Path (Join-Path $PluginDir ".git")) {
  Write-Host "Updating existing installation at $PluginDir ..."
  git -C $PluginDir pull --ff-only
} elseif (Test-Path $PluginDir) {
  Write-Error "$PluginDir already exists and is not a git repo. Remove it or update manually."
  exit 1
} else {
  git clone --depth 1 $RepoUrl $PluginDir
}

Write-Host ""
Write-Host "Installed at: $PluginDir"
Write-Host "Next step: Open Google Antigravity -> Side Pane '+' -> Threads (or restart if not yet listed)."
