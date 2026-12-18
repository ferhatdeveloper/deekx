# Deekx - Windows motor sunucusunu id.exfinpdks.com yapar (rs-ny public'i ezer).
# Yonetici gerekmez. Deekx / motor KAPALIYKEN calistirin, sonra acin.
$ErrorActionPreference = 'Stop'

$HostName = if ($env:VITE_RUSTDESK_ID_SERVER) { $env:VITE_RUSTDESK_ID_SERVER } else { 'id.exfinpdks.com' }
$PubKey = if ($env:VITE_RUSTDESK_PUB_KEY) { $env:VITE_RUSTDESK_PUB_KEY } else { 'HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=' }
$Relay = if ($env:VITE_RUSTDESK_RELAY_SERVER) { $env:VITE_RUSTDESK_RELAY_SERVER } else { $HostName }

$ConfigDir = Join-Path $env:APPDATA 'RustDesk\config'
$ConfigFile = Join-Path $ConfigDir 'RustDesk2.toml'
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null

# Onceki dosyadan local-ip-addr koru (varsa)
$localIp = $null
if (Test-Path $ConfigFile) {
  foreach ($line in Get-Content -LiteralPath $ConfigFile -ErrorAction SilentlyContinue) {
    if ($line -match "^\s*local-ip-addr\s*=\s*'([^']*)'") { $localIp = $Matches[1] }
  }
}

$rendezvous = "${HostName}:21116"
$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine("rendezvous_server = '$rendezvous'")
[void]$sb.AppendLine('nat_type = 1')
[void]$sb.AppendLine('serial = 0')
[void]$sb.AppendLine("unlock_pin = ''")
[void]$sb.AppendLine('')
[void]$sb.AppendLine('[options]')
[void]$sb.AppendLine("custom-rendezvous-server = '$HostName'")
[void]$sb.AppendLine("relay-server = '$Relay'")
[void]$sb.AppendLine("key = '$PubKey'")
if ($localIp) { [void]$sb.AppendLine("local-ip-addr = '$localIp'") }

# UTF-8 BOM YOK - PowerShell 5 Set-Content -Encoding UTF8 BOM ekler, TOML bozulur
$utf8NoBom = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($ConfigFile, $sb.ToString(), $utf8NoBom)

Write-Host "OK: $ConfigFile"
Write-Host "  ID/Relay: $HostName"
Write-Host ""
Write-Host "Sonraki adimlar:"
Write-Host "  1) Gorev Yoneticisi'nden RustDesk / deekx-engine / Deekx'i tamamen kapat"
Write-Host "  2) Deekx'i yeniden ac; kendi ID'nin gelmesini bekle"
Write-Host "  3) Diger makineye baglanirken O makinenin ID'sini yaz (Mac ornek: 360991696)"
Write-Host "  4) Eski rs-ny ID'leri bu sunucuda YOK - 'ID bulunamadi' normal"
