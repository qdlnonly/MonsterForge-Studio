[CmdletBinding()]
param([switch]$Test, [string]$Cache)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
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
        node src/desktop-dsp/reference-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Reference measurements failed'}
        node src/agent/fit-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Reference fit failed'}
        node src/desktop-ui/steady-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Layer level test failed'}
        node src/desktop-ui/source-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Procedural sources test failed'}
        node src/agent/test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Agent tests failed'}
        node src/desktop-ui/series-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Series tests failed'}
        node src/desktop-ui/character-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Character test failed'}
        node src/desktop-dsp/test.js --hybrid
        if ($LASTEXITCODE -ne 0) {throw 'Hybrid check failed'}
        node src/portable/batch-test.cjs
        if ($LASTEXITCODE -ne 0) {throw 'Native batch tests failed'}
    }
    $options = @()
    if ($Cache) { $options += @('--cache', $Cache) }
    if ($Test) { $options += '--test' }
    python -X utf8 package.py @options
    if ($LASTEXITCODE -ne 0) {throw 'Portable build failed'}
    Write-Output 'Ready: dist/MonsterForge-Studio-Win64.zip'
} finally {
    Pop-Location
}
