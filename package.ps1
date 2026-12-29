[CmdletBinding()]
param(
    [string] $Python = $env:RUNE_PYTHON,
    [switch] $SkipZip
)
$ErrorActionPreference = 'Stop'
$name = '玄符镇妖录'
if (-not $Python) {
    $defaultEnv = Join-Path $env:USERPROFILE 'miniconda3\envs\rune_game\python.exe'
    if ($env:VIRTUAL_ENV) { $Python = Join-Path $env:VIRTUAL_ENV 'Scripts\python.exe' }
    elseif ($env:CONDA_PREFIX) { $Python = Join-Path $env:CONDA_PREFIX 'python.exe' }
    elseif (Test-Path -LiteralPath $defaultEnv) { $Python = $defaultEnv }
    else { $Python = 'python.exe' }
}
$Python = (Get-Command $Python -CommandType Application | Select-Object -First 1).Source

# Only exchange the generated components. Other files, including data/, stay in place.
$undo = [System.Collections.Stack]::new()
function Move-PackageComponent([string] $From, [string] $To) {
    Move-Item -LiteralPath $From -Destination $To -ErrorAction Stop
    $undo.Push(@{ LiteralPath = $To; Destination = $From })
}

$oldPath = $env:PATH
$oldBackend = $env:MPLBACKEND
Push-Location -LiteralPath $PSScriptRoot
try {
    $bin = Join-Path (Split-Path $Python) 'Library\bin'
    if (Test-Path -LiteralPath $bin) { $env:PATH = "$bin;$env:PATH" }
    $env:MPLBACKEND = 'Agg'
    $dist = Join-Path $PSScriptRoot "dist\$name"
    $release = Join-Path $PSScriptRoot 'release'
    $stage = Join-Path $PSScriptRoot ("build\package-" + [guid]::NewGuid().ToString('N'))
    $backup = Join-Path $stage 'previous'
    $app = Join-Path $stage $name
    $archive = "$name-Win64.zip"
    New-Item -ItemType Directory -Path $backup -Force | Out-Null
    & $Python -m PyInstaller --distpath $stage --workpath "$stage\work" --noconfirm "$name.spec"
    if ($LASTEXITCODE -ne 0) { throw 'PyInstaller failed' }

    foreach ($file in @("$name.exe", '_internal\web\index.html', '_internal\web\game.js', '_internal\assets\models\hand_landmarker.task')) {
        if (-not (Test-Path -LiteralPath (Join-Path $app $file) -PathType Leaf)) { throw "Missing packaged file: $file" }
    }
    $parts = @(
        @{ Source = (Join-Path $app "$name.exe"); Target = (Join-Path $dist "$name.exe") }
        @{ Source = (Join-Path $app '_internal'); Target = (Join-Path $dist '_internal') }
    )
    if (-not $SkipZip) {
        # Zip the pristine build before it is installed beside any local records.
        $private = Get-ChildItem -LiteralPath $app -File -Recurse -Force |
            Where-Object { $_.Name -match '\.(db|sqlite3?|log)([-.].*)?$' } | Select-Object -First 1
        if ($private) { throw "Unexpected database or log in package: $($private.Name)" }
        New-Item -ItemType Directory -Path $release -Force | Out-Null
        $zip = Join-Path $stage $archive
        & $Python -m zipfile -c $zip $app
        if ($LASTEXITCODE -ne 0) { throw 'ZIP creation failed' }
        $parts += @{ Source = $zip; Target = (Join-Path $release $archive) }
    }

    New-Item -ItemType Directory -Path $dist -Force | Out-Null
    try {
        foreach ($part in $parts) {
            if (Test-Path -LiteralPath $part.Target) {
                Move-PackageComponent $part.Target (Join-Path $backup (Split-Path $part.Target -Leaf))
            }
            Move-PackageComponent $part.Source $part.Target
        }
    }
    catch {
        Write-Warning "Close the game before rebuilding. Rolling back, staging directory: $stage"
        while ($undo.Count) {
            $reverse = $undo.Pop()
            Move-Item @reverse -ErrorAction Stop
        }
        throw
    }

    if ((Resolve-Path -LiteralPath $stage).Path -eq $stage) {
        Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction Continue
    }
    Write-Host "App: $dist\$name.exe"
    if (-not $SkipZip) { Write-Host "ZIP: $release\$archive" }
}
finally {
    $env:PATH = $oldPath
    $env:MPLBACKEND = $oldBackend
    Pop-Location
}
