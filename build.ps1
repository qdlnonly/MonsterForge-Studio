[CmdletBinding()]
param([switch]$WebOnly, [switch]$Test)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (-not $WebOnly) {
        & ./src/desktop-host/build.ps1
        if ($LASTEXITCODE -ne 0) {throw 'Native build failed'}
    }
    python src/desktop-ui/build.py
    if ($LASTEXITCODE -ne 0) {throw 'UI build failed'}
    foreach ($example in 'examples','live-examples','cycle-examples','sounds-example','fx-example','studio-example') {
        node "src/desktop-ui/$example.cjs"
        if ($LASTEXITCODE -ne 0) {throw "Example render failed: $example"}
    }
    Copy-Item -LiteralPath 'src/desktop-ui/Changes.wav' -Destination 'src/desktop-preview/Examples/Changes.wav'
    if ($Test) {
        foreach ($script in 'voices-test.cjs','master-test.cjs','master-automation-test.cjs','wave-test.cjs','test.js','live-test.cjs','live-loop-test.cjs','seam-test.cjs','blend-test.cjs') {
            node "src/desktop-dsp/$script"
            if ($LASTEXITCODE -ne 0) {throw "DSP test failed: $script"}
        }
        node src/desktop-ui/character-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Character test failed'}
        node src/desktop-dsp/test.js --hybrid
        if ($LASTEXITCODE -ne 0) {throw 'Hybrid check failed'}
        if (-not $WebOnly) {
            & ./src/desktop-host/build.ps1 -SelfTest
            python src/desktop-ui/native.py
            if ($LASTEXITCODE -ne 0) {throw 'Self-test preparation failed'}
            & ./src/desktop-ui/test.ps1
            $log = Get-Content -Raw -Encoding utf8 -LiteralPath 'src/desktop-native-test/selftest.log'
            if ($log -notmatch 'DONE \d+ PCM' -or $log -match 'FAIL|TIMEOUT|BAD ') {throw 'Studio self-test failed'}
        }
    }
    if (-not $WebOnly) {
        python package.py
        if ($LASTEXITCODE -ne 0) {throw 'Packaging failed'}
    }
    Write-Output 'Ready: src/desktop-preview'
} finally {
    Pop-Location
}
