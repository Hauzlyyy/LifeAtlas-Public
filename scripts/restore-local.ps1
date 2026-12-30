param(
    [Parameter(Mandatory = $true)][string]$Archive,
    [Parameter(Mandatory = $true)][string]$DestinationDirectory,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$source = (Resolve-Path -LiteralPath $Archive).Path
if (Test-Path -LiteralPath "$source.sha256" -PathType Leaf) {
    $expected = (Get-Content -Raw -LiteralPath "$source.sha256").Trim()
    if ($expected -notmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $source).Hash -ne $expected) {
        throw 'Checksum arsip berbeda dari catatan SHA-256.'
    }
}
$target = [IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($DestinationDirectory))
if (Test-Path -LiteralPath $target) { throw 'Pilih folder tujuan baru. Folder yang sudah ada tidak ditimpa.' }
$parent = [IO.Path]::GetDirectoryName($target)
if (-not (Test-Path -LiteralPath $parent -PathType Container)) { throw 'Folder induk tujuan belum tersedia.' }
$staging = Join-Path $parent ('.lifeatlas-restore-' + [guid]::NewGuid())
$zip = [IO.Compression.ZipFile]::OpenRead($source)
try {
    $manifest = $zip.GetEntry('atlas.json')
    if (-not $manifest) { throw 'Cadangan tidak memuat atlas.json.' }
    $reader = [IO.StreamReader]::new($manifest.Open())
    try { $state = $reader.ReadToEnd() | ConvertFrom-Json }
    finally { $reader.Dispose() }
    if (-not $state -or 'entries' -notin $state.PSObject.Properties.Name -or $state.entries -isnot [Array]) {
        throw 'Format data cadangan tidak valid.'
    }
    $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $allowed = '^(atlas\.json|backup-manifest\.json|media/|media/[a-f0-9-]{36}(-thumb)?\.webp|(destination|planning)-catalog/((manifest\.json)|[a-f0-9]{24}(-thumb)?\.webp)?|public-assets/(bromo(-small)?\.webp|catalog/nepal-(annapurna|kathmandu)\.webp))$'
    foreach ($entry in $zip.Entries) {
        $name = $entry.FullName.Replace([char]92, [char]47)
        if ($name -notmatch $allowed -or -not $names.Add($name)) {
            throw 'Arsip berisi jalur atau nama file yang tidak didukung.'
        }
    }
    [IO.Directory]::CreateDirectory($staging) | Out-Null
    foreach ($entry in $zip.Entries) {
        $name = $entry.FullName.Replace([char]92, [char]47)
        if ($name.EndsWith('/')) { continue }
        $path = Join-Path $staging $name
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path)) | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path, $false)
    }
    & node (Join-Path $PSScriptRoot 'validate-recovery.mts') $staging
    if ($LASTEXITCODE -ne 0) { throw 'Pemeriksaan isi cadangan gagal.' }
    if (-not $DryRun) {
        [IO.Directory]::Move($staging, $target)
        Write-Output $target
    }
}
finally {
    $zip.Dispose()
    if (Test-Path -LiteralPath $staging -PathType Container) {
        $resolvedStage = (Resolve-Path -LiteralPath $staging).Path
        $resolvedParent = (Resolve-Path -LiteralPath $parent).Path.TrimEnd([IO.Path]::DirectorySeparatorChar)
        if ($resolvedStage.StartsWith($resolvedParent + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -and
            (Split-Path -Leaf $resolvedStage) -match '^\.lifeatlas-restore-[a-f0-9-]{36}$') {
            Remove-Item -LiteralPath $resolvedStage -Recurse -Force
        }
    }
}
