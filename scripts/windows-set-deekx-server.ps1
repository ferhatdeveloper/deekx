# Deekx — Windows motor sunucusunu id.exfinpdks.com yapar (rs-ny public'i ezer).
# Yönetici gerekmez. Deekx / motor kapalıyken çalıştırın, sonra Deekx'i açın.
$ErrorActionPreference = 'Stop'

$HostName = if ($env:VITE_RUSTDESK_ID_SERVER) { $env:VITE_RUSTDESK_ID_SERVER } else { 'id.exfinpdks.com' }
$PubKey = if ($env:VITE_RUSTDESK_PUB_KEY) { $env:VITE_RUSTDESK_PUB_KEY } else { 'HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=' }
$Relay = if ($env:VITE_RUSTDESK_RELAY_SERVER) { $env:VITE_RUSTDESK_RELAY_SERVER } else { $HostName }

$ConfigDir = Join-Path $env:APPDATA 'RustDesk\config'
$ConfigFile = Join-Path $ConfigDir 'RustDesk2.toml'
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null

$rendezvous = "${HostName}:21116"
$content = @"
rendezvous_server = '$rendezvous'
nat_type = 1
serial = 0
unlock_pin = ''

[options]
custom-rendezvous-server = '$HostName'
relay-server = '$Relay'
key = '$PubKey'
"@

Set-Content -Path $ConfigFile -Value $content -Encoding UTF8
Write-Host "OK: $ConfigFile"
Write-Host "  ID/Relay: $HostName"
Write-Host "Deekx'i yeniden baslatin; baglanti id.exfinpdks.com uzerinden gider."
