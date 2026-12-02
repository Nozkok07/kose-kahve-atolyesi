# Köşe Kahve Atölyesi - Instagram görsellerini kaynak HTML'lerden PNG'ye çevirir (Edge headless).
# Kullanım:  .\instagram\olustur.ps1 [-KullaniciAdi yeni.kullanici.adi]
# Önce node uret.mjs ile kaynak HTML'ler (menu.js fiyatlarıyla) yazılır, sonra Edge ile PNG'ler üretilir.
param([string]$KullaniciAdi = 'kosekahveatolyesi')
$ErrorActionPreference = 'Stop'
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$kok = $PSScriptRoot
Push-Location $kok
try { & node (Join-Path $kok 'uret.mjs') $KullaniciAdi; if ($LASTEXITCODE -ne 0) { throw 'uret.mjs basarisiz' } } finally { Pop-Location }
$kaynak = Join-Path $kok 'kaynak'
$gonderiler = Join-Path $kok 'gonderiler'
$profil = "$env:TEMP\kka-edge"   # Kullanıcının kendi Edge profiline dokunmamak için geçici profil
New-Item -ItemType Directory -Force $gonderiler | Out-Null

function Resim-Uret($html, $cikti, $gen, $yuk) {
    $url = 'file:///' + ($html -replace '\\', '/')
    $q = '"'
    $argumanlar = @('--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
        "--user-data-dir=$q$profil$q", '--virtual-time-budget=8000', "--window-size=$gen,$yuk",
        "--screenshot=$q$cikti$q", "$q$url$q")
    Remove-Item $cikti -ErrorAction SilentlyContinue
    Start-Process -FilePath $edge -ArgumentList $argumanlar -Wait -NoNewWindow
    if (-not (Test-Path $cikti)) { Write-Warning "Üretilemedi: $cikti" }
    Write-Host "Üretildi: $cikti"
}

Resim-Uret (Join-Path $kaynak 'profil.html') (Join-Path $kok 'profil-fotografi.png') 1080 1080
Get-ChildItem $kaynak -Filter '0*.html' | Sort-Object Name | ForEach-Object {
    Resim-Uret $_.FullName (Join-Path $gonderiler ($_.BaseName + '.png')) 1080 1350
}

# Geçici profili temizle
Start-Sleep -Seconds 2
Remove-Item $profil -Recurse -Force -ErrorAction SilentlyContinue
