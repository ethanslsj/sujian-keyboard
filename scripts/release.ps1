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
    $platforms = @('universal', 'arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64')
    $baseCode = ($metadata.elements | Where-Object { $_.type -eq 'UNIVERSAL' }).versionCode
    if ($metadata.elements.Count -ne $platforms.Count -or $baseCode -le 20200 -or $baseCode % 10 -ne 0) { throw 'Invalid release APK set.' }
    $target = Join-Path $root 'build/release'
    $null = New-Item -ItemType Directory -Path $target -Force
    $checksums = [System.Collections.Generic.List[string]]::new()
    $seen = [System.Collections.Generic.HashSet[string]]::new()
    foreach ($element in $metadata.elements) {
        $sourceApk = Join-Path $apkDir $element.outputFile
        $abi = $element.filters | Where-Object { $_.filterType -eq 'ABI' } | Select-Object -First 1 -ExpandProperty value
        if (!$abi) { $abi = 'universal' }
        $offset = [array]::IndexOf($platforms, $abi)
        if ($offset -lt 0 -or !$seen.Add($abi) -or $element.versionName -ne $version -or $element.versionCode -ne ($baseCode + $offset)) { throw "Unexpected APK metadata for $abi" }
        $fileName = "Sujian-$version-$abi.apk"
        $verification = & $signer verify --verbose --min-sdk-version 23 --print-certs $sourceApk 2>&1
        $verificationText = ($verification -join [Environment]::NewLine)
        if ($LASTEXITCODE -ne 0 -or $verificationText -notmatch 'd7cd8c525a19dc974ec34b626c529c70aae7ee9ec4093b582fb12cc25b876fe3' -or $verificationText -notmatch 'Verified using v1 scheme \(JAR signing\): true' -or $verificationText -notmatch 'Verified using v2 scheme \(APK Signature Scheme v2\): true') { throw "APK signature does not include the established certificate and v1/v2 schemes: $($element.outputFile)" }
        Copy-Item -LiteralPath $sourceApk -Destination (Join-Path $target $fileName)
        $digest = (Get-FileHash -LiteralPath $sourceApk -Algorithm SHA256).Hash.ToLowerInvariant()
        $checksums.Add("$digest  $fileName")
        Write-Output "Verified $fileName"
    }
    $checksumFile = "SHA256SUMS-$version.txt"
    $checksums | Set-Content -LiteralPath (Join-Path $target $checksumFile) -Encoding ascii
    Write-Output "Signed APKs and $checksumFile in $target"
} finally {
    Remove-Item Env:SUJIAN_STORE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:SUJIAN_KEYSTORE -ErrorAction SilentlyContinue
    Pop-Location
}
