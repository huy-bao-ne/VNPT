param([Parameter(Mandatory)][string]$Path)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$book=[IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Path).Path)
try {
  $entry=$book.GetEntry('xl/worksheets/sheet1.xml')
  if(!$entry -or $entry.Length -gt 5000000){throw 'Unexpected SmartBot export'}
  $reader=[IO.StreamReader]::new($entry.Open())
  try {
    $sheet=[xml]::new()
    $sheet.XmlResolver=$null
    $sheet.LoadXml($reader.ReadToEnd())
  } finally {$reader.Dispose()}
} finally {$book.Dispose()}
$groups=[ordered]@{}
foreach($row in ($sheet.worksheet.sheetData.row | Select-Object -Skip 1)){
  $cells=@{}
  foreach($cell in $row.c){$cells[$cell.r -replace '\d','']=([string]$cell.v).Trim()}
  $key=$cells.B
  if($key -cnotmatch '^[a-z_]+$'){throw "Missing intent at row $($row.r)"}
  if(!$groups.Contains($key)){$groups[$key]=@()}
  if($cells.C){
    if($cells.C -match '@|\d{8,}' -or $cells.C.Length -gt 500){throw "Review row $($row.r)"}
    $groups[$key]+=$cells.C
  }
}
$groups.GetEnumerator() | ForEach-Object {Write-Output "$($_.Key) $($_.Value.Count)"}
if($groups.Count -ne 16){throw 'Incomplete export'}
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'smartbot-console.json'),($groups|ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
