[CmdletBinding()]
param([switch]$SelfTest)

$ErrorActionPreference = 'Stop'
$version = '1.0.2903.40'
$packageName = "Microsoft.Web.WebView2.$version.nupkg"
$package = Join-Path $PSScriptRoot $packageName
$url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/" + $packageName.ToLowerInvariant()
$sha256 = 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'
$out = Join-Path $PSScriptRoot $(if ($SelfTest) { 'test' } else { 'dist' })
$null = New-Item -ItemType Directory -Force -Path $out
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { throw "Missing .NET Framework x64 compiler: $csc" }
if (-not (Test-Path -LiteralPath $package)) {
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $package
}
if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $sha256) {
    throw 'Unexpected WebView2 package hash.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($package)
try {
    $files = @{
        'lib/net462/Microsoft.Web.WebView2.Core.dll' = 'Microsoft.Web.WebView2.Core.dll'
        'lib/net462/Microsoft.Web.WebView2.WinForms.dll' = 'Microsoft.Web.WebView2.WinForms.dll'
        'runtimes/win-x64/native/WebView2Loader.dll' = 'WebView2Loader.dll'
        'NOTICE.txt' = 'WebView2-NOTICE.txt'
        'LICENSE.txt' = 'WebView2-LICENSE.txt'
    }
    foreach ($entry in $files.GetEnumerator()) {
        [System.IO.Compression.ZipFileExtensions]::ExtractToFile(
            $archive.GetEntry($entry.Key), (Join-Path $out $entry.Value), $true)
    }
} finally {
    $archive.Dispose()
}
$flags = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
    '/reference:System.Web.Extensions.dll',
    "/reference:$out\Microsoft.Web.WebView2.Core.dll",
    "/reference:$out\Microsoft.Web.WebView2.WinForms.dll",
    "/out:$out\MonsterForge.exe", "/win32manifest:$PSScriptRoot\app.manifest"
)
if (Test-Path -LiteralPath "$PSScriptRoot\app.ico") { $flags += "/win32icon:$PSScriptRoot\app.ico" }
if ($SelfTest) {
    $flags += @('/define:SELFTEST', "$PSScriptRoot\SelfTest.cs")
    Copy-Item -LiteralPath "$PSScriptRoot\SelfTest.html" -Destination "$out\index.html"
}
& $csc @flags "$PSScriptRoot\Host.cs" "$PSScriptRoot\WavBatch.cs"
if ($LASTEXITCODE -ne 0) { throw 'Compilation failed.' }
Write-Output "Built $out\MonsterForge.exe"
