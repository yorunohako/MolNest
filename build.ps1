param([string]$Toolchain)
$ErrorActionPreference = 'Stop'
$process = Get-Process -Id $PID
$previous = $process.PriorityClass
$priorFlags = $env:CARGO_ENCODED_RUSTFLAGS
if ($Toolchain) { $Toolchain = (Resolve-Path -LiteralPath $Toolchain).Path }
Push-Location -LiteralPath (Join-Path $PSScriptRoot 'src-tauri')
try {
    $process.PriorityClass = 'Idle'
    if ($Toolchain) { . $Toolchain }
    if (!(Test-Path -LiteralPath ../ui/index.html -PathType Leaf)) { throw 'Missing ui/index.html' }
    # Strip developer profile, source and toolchain paths from release diagnostics.
    $remaps = @("--remap-path-prefix=$env:USERPROFILE=/build","--remap-path-prefix=$PSScriptRoot=/source")
    if ($env:CARGO_HOME) { $remaps += "--remap-path-prefix=$env:CARGO_HOME=/cargo" }
    if ($env:RUSTUP_HOME) { $remaps += "--remap-path-prefix=$env:RUSTUP_HOME=/rust" }
    if ($env:CARGO_ENCODED_RUSTFLAGS) { $remaps = @($env:CARGO_ENCODED_RUSTFLAGS) + $remaps }
    elseif ($env:RUSTFLAGS) { $remaps = @($env:RUSTFLAGS.Trim() -split '\s+') + $remaps }
    $env:CARGO_ENCODED_RUSTFLAGS = $remaps -join [char]31
    cargo build --locked --offline --release --jobs 1 --target-dir target
    if ($LASTEXITCODE -ne 0) { throw "Cargo failed with code $LASTEXITCODE" }
    Copy-Item -LiteralPath target/release/MolNest.exe -Destination $PSScriptRoot
} finally {
    $process.PriorityClass = $previous
    $env:CARGO_ENCODED_RUSTFLAGS = $priorFlags
    Pop-Location
}
