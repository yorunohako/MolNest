param(
    [switch]$Candidate,
    [string]$Executable = (Join-Path $PSScriptRoot 'MolNest.exe'),
    [string]$OutputDirectory = $PSScriptRoot
)
$ErrorActionPreference = 'Stop'
[Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'Idle'
$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json).version
$exe = Get-Item -LiteralPath $Executable
if ($version -notmatch '^\d+\.\d+\.\d+$' -or $exe.VersionInfo.ProductVersion -ne $version) {
    throw '请先编译与源码版本一致的 MolNest.exe'
}
$dest = Join-Path $OutputDirectory "MolNest-$version-win-x64-Portable.zip"
if ($Candidate) { $dest += '.candidate' }
if (Test-Path -LiteralPath $dest) { throw "文件已存在 $dest" }
$stage = Join-Path ([IO.Path]::GetFullPath($env:TEMP)) ('MolNest-export-'+[guid]::NewGuid().ToString('N'))
$folder = Join-Path $stage 'MolNest'
$node = Join-Path $PSScriptRoot 'runtime\node.exe'
$tools = Join-Path $PSScriptRoot 'release-tools'
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    New-Item -ItemType Directory -Path $folder | Out-Null
    [IO.File]::Copy($exe.FullName,(Join-Path $folder 'MolNest.exe'))
    & $node (Join-Path $tools 'prepare.cjs') $PSScriptRoot $folder
    if ($LASTEXITCODE) { throw '发布内容检查失败' }
    $zip = Join-Path $stage 'package.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($folder,$zip,[IO.Compression.CompressionLevel]::Optimal,$true)
    $unpack = Join-Path $stage 'unpacked'
    [IO.Compression.ZipFile]::ExtractToDirectory($zip,$unpack)
    $app = Join-Path $unpack 'MolNest'
    foreach ($file in (Get-ChildItem -LiteralPath $folder -Recurse -File -Force)) {
        $entry = Join-Path $app ($file.FullName.Substring($folder.Length+1))
        if (![Linq.Enumerable]::SequenceEqual[byte]([IO.File]::ReadAllBytes($file.FullName),[IO.File]::ReadAllBytes($entry))) {
            throw "校验失败 $entry"
        }
    }
    & (Join-Path $app 'runtime\node.exe') (Join-Path $tools 'smoke.cjs') $app
    if ($LASTEXITCODE) { throw '便携版自检失败' }
    [IO.File]::Copy($zip,$dest)
    Get-Item -LiteralPath $dest | Format-Table Name,Length
} finally {
    $resolved = (Get-Item -LiteralPath $stage -Force).FullName
    if ($resolved -eq $stage -and (Split-Path $resolved -Leaf) -match '^MolNest-export-[a-f0-9]{32}$' -and
        (Split-Path $resolved -Parent) -eq [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')) {
        Remove-Item -LiteralPath $stage -Recurse -Force
    }
}
