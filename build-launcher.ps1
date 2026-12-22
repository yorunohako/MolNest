param([string]$Toolchain)
$ErrorActionPreference = 'Stop'

# Match the installed main binary even while a newer release is being prepared.
$main = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'MolNest.exe')
$productVersion = $main.VersionInfo.ProductVersion
if ($productVersion -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:\.[0-9]+)?$') {
    throw "Invalid MolNest.exe ProductVersion '$productVersion'"
}
$parts = @($productVersion.Split('.') | ForEach-Object { [uint16]$_ })
if ($parts.Count -eq 3) { $parts += 0 }
$numericVersion = $parts -join ','

$src = Join-Path $PSScriptRoot 'src-tauri'
$launcher = (Resolve-Path -LiteralPath (Join-Path $src 'launcher.rs')).Path
$icon = (Resolve-Path -LiteralPath (Join-Path $src 'icons\icon.ico')).Path.Replace('\','/')
if ($Toolchain) { $Toolchain = (Resolve-Path -LiteralPath $Toolchain).Path }
$outDir = Join-Path $src "target\desktop-launcher\$productVersion"
[IO.Directory]::CreateDirectory($outDir) | Out-Null

$resource = @"
#pragma code_page(65001)
1 ICON "$icon"
1 VERSIONINFO
 FILEVERSION $numericVersion
 PRODUCTVERSION $numericVersion
 FILEFLAGSMASK 0x3fL
 FILEFLAGS 0
 FILEOS 0x40004L
 FILETYPE 0x1L
 FILESUBTYPE 0
BEGIN
 BLOCK "StringFileInfo"
 BEGIN
  BLOCK "040904B0"
  BEGIN
   VALUE "FileDescription", "MolNest Desktop Launcher\0"
   VALUE "FileVersion", "$productVersion\0"
   VALUE "InternalName", "MolNestLauncher\0"
   VALUE "OriginalFilename", "MolNest.exe\0"
   VALUE "ProductName", "MolNest\0"
   VALUE "ProductVersion", "$productVersion\0"
  END
 END
 BLOCK "VarFileInfo"
 BEGIN
  VALUE "Translation", 0x409, 1200
 END
END
"@

$process = Get-Process -Id $PID
$previous = $process.PriorityClass
Push-Location -LiteralPath $outDir
try {
    $process.PriorityClass = 'Idle'
    if ($Toolchain) { . $Toolchain }
    [IO.File]::WriteAllText((Join-Path $outDir 'launcher.rc'), $resource, [Text.UTF8Encoding]::new($false))
    rc.exe /nologo /fo launcher.res launcher.rc
    if ($LASTEXITCODE -ne 0) { throw "Resource compiler failed with code $LASTEXITCODE" }
    rustc.exe $launcher --remap-path-prefix "$env:USERPROFILE=/build" --remap-path-prefix "$PSScriptRoot=/source" --edition=2021 --target x86_64-pc-windows-msvc -C opt-level=s -C link-arg=launcher.res -o MolNestLauncher.exe
    if ($LASTEXITCODE -ne 0) { throw "Launcher build failed with code $LASTEXITCODE" }
    $output = Get-Item -LiteralPath (Join-Path $outDir 'MolNestLauncher.exe')
    $info = $output.VersionInfo
    if ($info.ProductVersion -ne $productVersion -or $info.FileVersion -ne $productVersion -or
        $info.FileDescription -ne 'MolNest Desktop Launcher') {
        throw "Unexpected launcher version information for $productVersion"
    }
    [pscustomobject]@{ FullName = $output.FullName; ProductVersion = $info.ProductVersion; Length = $output.Length }
} finally {
    $process.PriorityClass = $previous
    Pop-Location
}
