$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '../desktop-native-test'
$exe = Join-Path $root 'MonsterForge.exe'
$proc = Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -Wait -PassThru
Get-Content -LiteralPath (Join-Path $root 'selftest.log') -Encoding UTF8
Get-ChildItem -LiteralPath $root -File | Where-Object Extension -in '.wav','.forge' | Get-FileHash | Format-List Path,Hash
