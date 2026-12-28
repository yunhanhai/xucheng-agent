# Apply project-local paths to this PowerShell session and its child processes.
& {
    param([string]$ProjectRoot)

    $scratchDir = Join-Path $ProjectRoot 'scratch'
    $tempDir = Join-Path $scratchDir 'tmp'
    $npmCacheDir = Join-Path $scratchDir 'npm-cache'
    $dataDir = Join-Path $ProjectRoot 'data'
    foreach ($directory in @($tempDir, $npmCacheDir, $dataDir)) {
        [System.IO.Directory]::CreateDirectory($directory) | Out-Null
    }

    $env:TEMP = $tempDir
    $env:TMP = $tempDir
    $env:TMPDIR = $tempDir
    $env:npm_config_cache = $npmCacheDir
    $env:ELECTRON_CACHE = Join-Path $scratchDir 'electron-cache'
    $env:electron_config_cache = $env:ELECTRON_CACHE
    $env:XUCHENG_AGENT_HOME = $dataDir
} ([System.IO.Path]::GetDirectoryName($PSScriptRoot))
