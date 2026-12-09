param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile,
    [string]$DatabasePath = '..\data\ambulans.sqlite',
    [string]$BackupDirectory = '..\backups'
)

$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $BackupFile).Path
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

if ([string]::Equals($source, $database, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'File backup dan database tujuan tidak boleh sama.'
}

$databaseDirectory = Split-Path -Parent $database
New-Item -ItemType Directory -Path $databaseDirectory -Force | Out-Null
New-Item -ItemType Directory -Path $backupDirectoryPath -Force | Out-Null

$stagingFile = "$database.restore.tmp"
try {
    Copy-Item -LiteralPath $source -Destination $stagingFile -Force
    if (Test-Path -LiteralPath $database -PathType Leaf) {
        $timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        $beforeRestore = Join-Path $backupDirectoryPath "ambulans-before-restore-$timestamp.sqlite"
        Copy-Item -LiteralPath $database -Destination $beforeRestore
        Write-Output "Database sebelum restore disimpan: $beforeRestore"
    }

    foreach ($suffix in @('-wal', '-shm')) {
        $sidecar = "$database$suffix"
        if (Test-Path -LiteralPath $sidecar -PathType Leaf) {
            Remove-Item -LiteralPath $sidecar
        }
    }

    Move-Item -LiteralPath $stagingFile -Destination $database -Force
    Write-Output "Database dipulihkan dari: $source"
}
finally {
    if (Test-Path -LiteralPath $stagingFile -PathType Leaf) {
        Remove-Item -LiteralPath $stagingFile
    }
}
