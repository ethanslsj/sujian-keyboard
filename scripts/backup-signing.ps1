param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
$target = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $target) { throw 'Choose a new .p12 file outside the repository.' }
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path + '\'
if ($target.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or !($target.EndsWith('.p12'))) { throw 'Choose a new .p12 file outside the repository.' }
$local = Join-Path $env:LOCALAPPDATA 'SujianKeyboard\signing'
if (!$env:JAVA_HOME) { $env:JAVA_HOME = Join-Path $env:LOCALAPPDATA 'Java\jdk-17' }
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$source = Join-Path $local 'sujian.p12'
$current = Get-Content -LiteralPath (Join-Path $local 'pass.dpapi') -Raw | ConvertTo-SecureString
$newPass = Read-Host 'Backup passphrase (at least 12 characters)' -AsSecureString
$again = Read-Host 'Confirm backup passphrase' -AsSecureString
try {
    $env:SUJIAN_BACKUP_PASS = [Net.NetworkCredential]::new('', $newPass).Password
    if ($newPass.Length -lt 12 -or $env:SUJIAN_BACKUP_PASS -cne [Net.NetworkCredential]::new('', $again).Password) { throw 'The passphrases must match and contain at least 12 characters.' }
    $env:SUJIAN_SOURCE_PASS = [Net.NetworkCredential]::new('', $current).Password
    & $keytool -importkeystore -srckeystore $source -srcalias sujian -srcstoretype PKCS12 -srcstorepass:env SUJIAN_SOURCE_PASS -destkeystore $target -destalias sujian -deststoretype PKCS12 -deststorepass:env SUJIAN_BACKUP_PASS -destkeypass:env SUJIAN_BACKUP_PASS
    if ($LASTEXITCODE -ne 0) { throw 'Backup failed.' }
    & $keytool -list -keystore $target -storetype PKCS12 -alias sujian -storepass:env SUJIAN_BACKUP_PASS
    if ($LASTEXITCODE -ne 0) { throw 'Backup verification failed.' }
} finally {
    Remove-Item Env:SUJIAN_SOURCE_PASS -ErrorAction SilentlyContinue
    Remove-Item Env:SUJIAN_BACKUP_PASS -ErrorAction SilentlyContinue
}
