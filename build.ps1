param([string]$OutputFile = 'build/沧海桑田·农具版.exe')

$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path -LiteralPath $compiler -PathType Leaf)) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe'
}
if (!(Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw '找不到 .NET Framework 4.x C# 编译器 (csc.exe)。'
}

# These filenames are also the resource names read by the game.
$images = [ordered]@{
    'scenes' = 'farm.png', 'house.png', 'port.png'
    'scene-motion' = 'farm-motion.png', 'house-motion.png', 'harbor-motion.png', 'clear-sky.png',
                     'window-valley.png', 'flight-window.png', 'window-flowers.png', 'trailing-vine.png',
                     'curtain-left.png', 'curtain-right.png', 'mill-blades.png'
    'farming' = 'farmer.png', 'items.png', 'spade.png', 'watering-can.png', 'soil.png',
                'turf.png', 'plants.png', 'garden-crops.png'
    'automation' = 'seed-depot.png', 'seed-cradle.png', 'seed-bay-deck.png', 'field-fleet.png'
    'fishing' = 'fishing-bay.jpg', 'fishing-skiff.png', 'fishing-catches.png'
}
$audio = 'pasture', 'till', 'sow', 'water', 'pick', 'reap', 'fertilize', 'float-splash', 'bite'

Push-Location -LiteralPath $PSScriptRoot
try {
    $resourceArgs = @()
    foreach ($group in $images.Keys) {
        foreach ($name in $images[$group]) {
            $resourceArgs += "/resource:assets/art/$group/$name,$name"
        }
    }
    foreach ($name in $audio) {
        $resourceArgs += "/resource:assets/audio/$name.wav,audio.$name.wav"
    }

    $sources = @(Get-ChildItem -LiteralPath src -Filter '*.cs' -Recurse -File |
                 Sort-Object FullName | ForEach-Object { $_.FullName })
    if ($sources.Count -eq 0) { throw 'src 中找不到 C# 源码。' }

    $output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile)
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($output))
    & $compiler /nologo /optimize+ /codepage:65001 /target:winexe /platform:anycpu /win32manifest:config/game.manifest /win32icon:assets/watch.ico "/out:$output" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Xml.dll @resourceArgs @sources
    if ($LASTEXITCODE -ne 0) { throw '游戏编译失败。' }
    Write-Output "已生成 $output"
} finally {
    Pop-Location
}
