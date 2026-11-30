# Crea il pacchetto installabile instantgaming-price-tracker.streamDeckPlugin
# (un archivio zip della cartella .sdPlugin, con percorsi in formato standard "/").
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$dir  = 'dev.lucytek.instantgaming-price-tracker.sdPlugin'
$out  = Join-Path $root 'instantgaming-price-tracker.streamDeckPlugin'

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
if (Test-Path $out) { Remove-Item $out }
$zip = [IO.Compression.ZipFile]::Open($out, 'Create')
try {
    Get-ChildItem (Join-Path $root $dir) -Recurse -File |
        Where-Object { $_.FullName -notmatch '\\logs\\' } |
        ForEach-Object {
            $rel = $dir + '/' + ($_.FullName.Substring((Join-Path $root $dir).Length + 1) -replace '\\', '/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal')
        }
} finally { $zip.Dispose() }
Write-Host "Creato $out"
