param([string]$Destination, [string]$DataDirectory)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression
$project = Split-Path -Parent $PSScriptRoot
$storage = if ($DataDirectory) { $DataDirectory } elseif ($env:LIFEATLAS_DEMO -eq '1') {
    Join-Path $project '.lifeatlas/demo'
} else { Join-Path $project '.lifeatlas' }
$stateFile = Join-Path $storage 'atlas.json'
if (-not (Test-Path -LiteralPath $stateFile -PathType Leaf)) {
    throw 'Data lokal belum tersedia. Buka atlas lokal untuk membuat penyimpanan terlebih dahulu.'
}
if (-not $Destination) {
    $timestamp = [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + 'Z'
    $Destination = Join-Path $project "lifeatlas-backup-$timestamp.zip"
}
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if ((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath "$target.sha256")) {
    throw 'File cadangan atau checksum sudah ada. Pilih nama yang berbeda.'
}
$parent = Split-Path -Parent $target
if (-not (Test-Path -LiteralPath $parent -PathType Container)) { throw 'Folder tujuan cadangan belum tersedia.' }
$files = [ordered]@{ 'atlas.json' = $stateFile }
foreach ($folder in @('media', 'destination-catalog', 'planning-catalog')) {
    $path = Join-Path $storage $folder
    if (-not (Test-Path -LiteralPath $path -PathType Container)) { continue }
    if ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Direktori media harus berada di penyimpanan lokal.' }
    foreach ($file in Get-ChildItem -LiteralPath $path -File) {
        $valid = if ($folder -eq 'media') { $file.Name -match '^[a-f0-9-]{36}(-thumb)?\.webp$' }
            else { $file.Name -match '^(manifest\.json|[a-f0-9]{24}(-thumb)?\.webp)$' }
        if ($valid) { $files["$folder/$($file.Name)"] = $file.FullName }
    }
}
foreach ($file in @('bromo.webp', 'bromo-small.webp', 'catalog/nepal-annapurna.webp', 'catalog/nepal-kathmandu.webp')) {
    $files["public-assets/$file"] = Join-Path (Join-Path $project 'public') $file
}
$temporary = Join-Path $parent ("lifeatlas-backup-building-$([guid]::NewGuid()).zip")
$inventory = [Collections.Generic.List[object]]::new()
function Write-AtlasArchive {
    $zip = [IO.Compression.ZipFile]::Open($temporary, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($name in $files.Keys) {
            $file = Get-Item -LiteralPath $files[$name]
            if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Arsip hanya menerima berkas lokal biasa.' }
            $handle = [IO.File]::Open($file.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
            try {
                $hash = (Get-FileHash -InputStream $handle -Algorithm SHA256).Hash.ToLowerInvariant()
                $handle.Position = 0
                $entry = $zip.CreateEntry($name, [IO.Compression.CompressionLevel]::Optimal)
                $output = $entry.Open()
                try { $handle.CopyTo($output) }
                finally { $output.Dispose() }
                $inventory.Add([ordered]@{ path = $name; bytes = $handle.Length; sha256 = $hash })
            } finally { $handle.Dispose() }
        }
        $manifest = [ordered]@{ schema_version = 1; created_at = [DateTime]::UtcNow.ToString('o'); files = @($inventory.ToArray()) }
        $writer = [IO.StreamWriter]::new($zip.CreateEntry('backup-manifest.json').Open(), [Text.UTF8Encoding]::new($false))
        try { $writer.Write(($manifest | ConvertTo-Json -Depth 5 -Compress)) }
        finally { $writer.Dispose() }
    } finally { $zip.Dispose() }
}
try {
    Write-AtlasArchive
    # Verify the finished ZIP, including referenced photos, before publishing it.
    & (Join-Path $PSScriptRoot 'restore-local.ps1') -Archive $temporary -DestinationDirectory "$temporary.check" -DryRun | Out-Null
    $digest = (Get-FileHash -LiteralPath $temporary -Algorithm SHA256).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText("$temporary.sha256", "$digest`n", [Text.UTF8Encoding]::new($false))
    [IO.File]::Move($temporary, $target)
    [IO.File]::Move("$temporary.sha256", "$target.sha256")
} finally {
    foreach ($partial in @($temporary, "$temporary.sha256")) {
        if (Test-Path -LiteralPath $partial -PathType Leaf) { Remove-Item -LiteralPath $partial -Force }
    }
}
Write-Output $target
