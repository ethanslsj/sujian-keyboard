# Run from PowerShell on the Windows profile which owns the release identity.
param([string]$SigningDir = (Join-Path $env:LOCALAPPDATA 'SujianKeyboard\signing'))
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (!$env:JAVA_HOME) { $env:JAVA_HOME = Join-Path $env:LOCALAPPDATA 'Java\jdk-17' }
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$keyFile = (Resolve-Path -LiteralPath (Join-Path $SigningDir 'sujian.p12')).Path
$secretFile = (Resolve-Path -LiteralPath (Join-Path $SigningDir 'pass.dpapi')).Path
$signer = Join-Path $env:ANDROID_HOME 'build-tools\35.0.0\apksigner.bat'
if (!(Test-Path -LiteralPath $signer)) { throw 'Install Android SDK Build Tools 35.0.0.' }
Push-Location $root
try {
    foreach ($task in @('check', 'test', 'build')) {
        & npm run $task
        if ($LASTEXITCODE -ne 0) { throw "npm run $task failed" }
    }
    $secret = Get-Content -LiteralPath $secretFile -Raw | ConvertTo-SecureString
    $env:SUJIAN_KEYSTORE = $keyFile
    $env:SUJIAN_STORE_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
    & .\android\gradlew.bat -p android --no-daemon :app:lintRelease :app:assembleRelease
    if ($LASTEXITCODE -ne 0) { throw 'Android build failed.' }
    $apkDir = 'android/app/build/outputs/apk/release'
    $metadata = Get-Content "$apkDir/output-metadata.json" -Raw | ConvertFrom-Json
    $version = $metadata.elements[0].versionName
    if ($version -ne (Get-Content 'package.json' -Raw | ConvertFrom-Json).version) { throw 'Web and Android versions differ.' }
    $apk = "$apkDir/app-release.apk"
    & $signer verify --verbose --print-certs $apk
    if ($LASTEXITCODE -ne 0) { throw 'The release APK signature was not verified.' }
    $fileName = "Sujian-$version.apk"
    $target = Join-Path $root 'build/release'
    $null = New-Item -ItemType Directory -Path $target -Force
    Copy-Item -LiteralPath $apk -Destination (Join-Path $target $fileName)
    $digest = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLowerInvariant()
    "$digest  $fileName" | Set-Content -LiteralPath (Join-Path $target 'SHA256SUMS.txt') -Encoding ascii
    Write-Output "Signed APK and SHA256SUMS.txt in $target"
} finally {
    Remove-Item Env:SUJIAN_STORE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:SUJIAN_KEYSTORE -ErrorAction SilentlyContinue
    Pop-Location
}
