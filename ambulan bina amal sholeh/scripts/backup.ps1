param(
    [string]$DatabasePath = '..\data\ambulans.sqlite',
    [string]$BackupDirectory = '..\backups'
)

$ErrorActionPreference = 'Stop'
if ([System.IO.Path]::IsPathRooted($DatabasePath)) {
    $database = [System.IO.Path]::GetFullPath($DatabasePath)
} else {
    $database = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot $DatabasePath))
}
if ([System.IO.Path]::IsPathRooted($BackupDirectory)) {
    $backupDirectoryPath = [System.IO.Path]::GetFullPath($BackupDirectory)
} else {
    $backupDirectoryPath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot $BackupDirectory))
}

if (-not (Test-Path -LiteralPath $database -PathType Leaf)) {
    throw "Database tidak ditemukan: $database"
}

New-Item -ItemType Directory -Path $backupDirectoryPath -Force | Out-Null
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupFile = Join-Path $backupDirectoryPath "ambulans-$timestamp.sqlite"
Copy-Item -LiteralPath $database -Destination $backupFile
Write-Output "Backup tersimpan: $backupFile"
