# Render the synthetic document set locally on Windows. This does not invoke OCR.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$dir=Join-Path $PSScriptRoot 'prescription-images'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$rows=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'prescriptions-60.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$dark=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#17293A'))
$blue=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#215989'))
$soft=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#EDF5FA'))
$rule=[Drawing.Pen]::new([Drawing.ColorTranslator]::FromHtml('#C8D9E6'),2)
$normal=[Drawing.Font]::new('Arial',38,[Drawing.FontStyle]::Regular,[Drawing.GraphicsUnit]::Pixel)
$title=[Drawing.Font]::new('Arial',40,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
$small=[Drawing.Font]::new('Arial',24,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
foreach($row in $rows){
  $lines=$row.rawText -split "\r?\n"
  $image=[Drawing.Bitmap]::new(1440,740)
  $g=[Drawing.Graphics]::FromImage($image)
  try {
    $g.Clear([Drawing.Color]::White)
    $g.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.FillRectangle($blue,0,0,1440,12)
    $g.DrawString($lines[0],$title,$blue,68,60)
    $g.DrawString(('NB-{0:D4}' -f [int]$row.personId),$small,$blue,1220,73)
    $g.DrawLine($rule,72,150,1368,150)
    $g.DrawString($lines[1],$normal,$dark,68,192)
    $g.DrawString($lines[2],$normal,$dark,68,280)
    $g.FillRectangle($soft,54,368,1332,96)
    $g.DrawString($lines[3],$normal,$dark,68,392)
    $g.DrawString($lines[4],$normal,$dark,68,506)
    $g.DrawLine($rule,72,622,1368,622)
    $g.DrawString('CARELOOP    /    DEMO ONLY    /    KHÔNG DÙNG ĐỂ ĐIỀU TRỊ',$small,$blue,68,658)
    $image.Save((Join-Path $dir ('rx-{0:D3}.png' -f [int]$row.personId)),[Drawing.Imaging.ImageFormat]::Png)
  } finally { $g.Dispose(); $image.Dispose() }
}
foreach($resource in @($normal,$title,$small,$rule,$dark,$blue,$soft)){ $resource.Dispose() }
