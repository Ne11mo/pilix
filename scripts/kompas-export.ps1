param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Destination
)

$ErrorActionPreference = 'Stop'
$kompasType = [Type]::GetTypeFromProgID('KOMPAS.Application.5')
if ($null -eq $kompasType) { exit 3 }

try {
  $kompas = [Activator]::CreateInstance($kompasType)
}
catch {
  exit 3
}

$document = $kompas.Document2D()
$opened = $false
try {
  # 1 opens the private temporary copy without a visible document window.
  $opened = $document.ksOpenDocument($Source, 1)
  if (!$opened) { throw 'KOMPAS could not open the CDW.' }
  if (!$document.ksSaveToDXF($Destination)) { throw 'KOMPAS could not export the drawing to DXF.' }
}
finally {
  if ($opened) { [void]$document.ksCloseDocument() }
}
