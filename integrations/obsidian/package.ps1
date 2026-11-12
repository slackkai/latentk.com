$ErrorActionPreference = 'Stop'
$taskRoot = $PSScriptRoot
$taskManifest = Get-Content -Raw -LiteralPath (Join-Path $taskRoot 'manifest.json') | ConvertFrom-Json
$taskArchivePath = Join-Path $taskRoot "LatentK-Notebook-$($taskManifest.version).zip"
$taskTemporaryPath = $taskArchivePath + '.tmp-' + [guid]::NewGuid().ToString('N')
$taskEntries = @('LatentK Notebook','snippets','examples','showcase','src/showcase.css','showcase.html','README.md','ADAPTATION.md','VALIDATION.md','previews/fixes-reading.png','previews/fixes-footnote.png','previews/fixes-editing.png','previews/edit-corner-fixed.png','previews/edit-measurements.json','previews/notice-contrast.json','previews/ui-contrast.json','previews/filename-warning-fixed.png')
if (-not [System.IO.Path]::GetFullPath($taskTemporaryPath).StartsWith([System.IO.Path]::GetFullPath($taskRoot) + [System.IO.Path]::DirectorySeparatorChar)) { throw 'Archive must remain inside this integration' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$taskArchive = [System.IO.Compression.ZipFile]::Open($taskTemporaryPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($taskItem in $taskEntries) {
    $taskPath = Join-Path $taskRoot $taskItem
    $taskFiles = if (Test-Path -LiteralPath $taskPath -PathType Container) { Get-ChildItem -LiteralPath $taskPath -Recurse -File -Force } else { Get-Item -LiteralPath $taskPath }
    foreach ($taskFile in $taskFiles) {
      $taskName = [System.IO.Path]::GetRelativePath($taskRoot, $taskFile.FullName).Replace('\','/')
      if ($taskName.StartsWith('../') -or [System.IO.Path]::IsPathRooted($taskName)) { throw 'Unexpected archive path' }
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($taskArchive,$taskFile.FullName,$taskName,[System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
  }
} finally { $taskArchive.Dispose() }
$taskArchive = [System.IO.Compression.ZipFile]::OpenRead($taskTemporaryPath)
try {
  foreach ($taskEntry in $taskArchive.Entries) {
    $taskInput = [System.IO.File]::ReadAllBytes((Join-Path $taskRoot $taskEntry.FullName))
    $taskStream = $taskEntry.Open()
    $taskBuffer = [System.IO.MemoryStream]::new()
    $taskHasher = [System.Security.Cryptography.SHA256]::Create()
    try {
      $taskStream.CopyTo($taskBuffer)
      if ([Convert]::ToHexString($taskHasher.ComputeHash($taskInput)) -ne [Convert]::ToHexString($taskHasher.ComputeHash($taskBuffer.ToArray()))) { throw "ZIP content mismatch: $($taskEntry.FullName)" }
    } finally { $taskStream.Dispose(); $taskBuffer.Dispose(); $taskHasher.Dispose() }
  }
  Write-Output "ZIP verified: $($taskArchive.Entries.Count) files match source bytes."
} finally { $taskArchive.Dispose() }
Move-Item -LiteralPath $taskTemporaryPath -Destination $taskArchivePath -Force
Get-Item -LiteralPath $taskArchivePath | Select-Object Name, Length
