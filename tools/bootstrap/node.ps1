# Downloads a portable Node.js (the current LTS line) into .local\node, checks it against the
# official checksums, and unpacks it. No admin rights; nothing is installed outside this folder.
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$Local = Join-Path $Root ".local"
$Download = Join-Path $Local "download"
$Arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "arm64" } else { "x64" }
$Base = "https://nodejs.org/dist/latest-v24.x"

$Sums = (Invoke-WebRequest -UseBasicParsing "$Base/SHASUMS256.txt").Content
$Line = ($Sums -split "`n") | Where-Object { $_ -match "node-v[\d.]+-win-$Arch\.zip\s*$" } | Select-Object -First 1
if (-not $Line) { throw "No Windows $Arch build found in $Base" }
$Hash, $Name = $Line.Trim() -split "\s+"

New-Item -ItemType Directory -Force -Path $Download | Out-Null
$Zip = Join-Path $Download $Name
Write-Host "Downloading $Name ..."
Invoke-WebRequest -UseBasicParsing "$Base/$Name" -OutFile $Zip
# The hash comes from .NET, not Get-FileHash: started from PowerShell 7 (the terminal of many
# editors), Windows PowerShell inherits its module path and cannot load Get-FileHash.
$Stream = [IO.File]::OpenRead($Zip)
try {
  $Actual = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($Stream) | ForEach-Object { $_.ToString("x2") })
} finally {
  $Stream.Dispose()
}
if ($Actual -ne $Hash.ToLower()) {
  Remove-Item $Zip -Force
  throw "The download of $Name does not match its checksum."
}

# Windows' own tar (10 and 11) unpacks much faster than Expand-Archive. Name it in full: a GNU tar
# from Git can come first on PATH, and it cannot read zip files.
& (Join-Path $env:SystemRoot "System32\tar.exe") -xf $Zip -C $Download
if ($LASTEXITCODE -ne 0) { Expand-Archive $Zip -DestinationPath $Download -Force }
$Target = Join-Path $Local "node"
# Windows does not delete a node.exe that runs, for example under a video page server that started before this
# download, and Remove-Item would stop halfway through the folder. A running node.exe can move, so the old folder
# moves aside, and the tool deletes it once nothing runs on it (tools/video.ts).
if (Test-Path $Target) {
  $Old = Join-Path $Local ("node-old-" + (Get-Date -Format "yyyyMMddHHmmss"))
  try {
    Move-Item $Target $Old
  } catch {
    throw "Cannot replace .local\node, because a program still uses a file in it. Close the video page and the programs that run the tool, then try again."
  }
}
Move-Item (Join-Path $Download ($Name -replace "\.zip$", "")) $Target
Remove-Item $Zip -Force
Write-Host "Node.js is ready in .local\node"
