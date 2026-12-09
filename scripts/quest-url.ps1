$ErrorActionPreference = "Stop"

$ip = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object {
    $_.IPAddress -notlike "127.*" -and
    $_.IPAddress -notlike "169.254.*" -and
    $_.PrefixOrigin -ne "WellKnown"
  } |
  Sort-Object InterfaceMetric |
  Select-Object -First 1 -ExpandProperty IPAddress

if (-not $ip) {
  throw "No LAN IPv4 address found. Connect this PC and the Quest to the same Wi-Fi network."
}

Write-Host ""
Write-Host "Quest URL:"
Write-Host "  https://$ip`:5173"
Write-Host ""
Write-Host "Run this in another terminal first:"
Write-Host "  npm run dev:quest"
Write-Host ""
Write-Host "Open that HTTPS URL in the Meta Quest Browser. Accept the local certificate warning if prompted, then press Enter VR."
