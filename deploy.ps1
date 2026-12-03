# ========================================================
# Script Deploy ke Google Cloud Run (PowerShell)
# ========================================================

$ErrorActionPreference = "Stop"

# Konfigurasi Default
$SERVICE_NAME = "infimech-workspace"
$REGION       = "asia-southeast1" # Jakarta / Singapore
$DATABASE_URL = "mysql://u533684840_erpinf:Infimech.web123@srv2092.hstgr.io:3306/u533684840_erpinfimech"
$JWT_SECRET   = "infimech_erp_secret_2026_xK9mP"

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "🚀 Memulai Deployment ke Google Cloud Run" -ForegroundColor Green
Write-Host "Service Name : $SERVICE_NAME"
Write-Host "Region       : $REGION"
Write-Host "========================================================" -ForegroundColor Cyan

# 1. Cek gcloud CLI
if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
    Write-Host "❌ Error: gcloud CLI belum terpasang." -ForegroundColor Red
    Write-Host "Silakan download dan install: https://cloud.google.com/sdk/docs/install"
    exit 1
}

# 2. Cek Project ID aktif
$PROJECT_ID = (gcloud config get-value project 2>$null).Trim()
if ([string]::IsNullOrWhiteSpace($PROJECT_ID)) {
    $PROJECT_ID = Read-Host "Masukkan GCP Project ID Anda"
    gcloud config set project $PROJECT_ID
}
Write-Host "✅ Menggunakan Project ID: $PROJECT_ID" -ForegroundColor Yellow

# 3. Deploy langsung via Cloud Build ke Cloud Run
Write-Host "📦 Mengunggah source code dan membangun container di Google Cloud..." -ForegroundColor Cyan

gcloud run deploy $SERVICE_NAME `
    --source . `
    --region $REGION `
    --platform managed `
    --allow-unauthenticated `
    --set-env-vars DATABASE_URL="$DATABASE_URL",JWT_SECRET="$JWT_SECRET" `
    --memory 512Mi `
    --cpu 1 `
    --min-instances 0 `
    --max-instances 5

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "🎉 Deployment Berhasil!" -ForegroundColor Green
Write-Host "Aplikasi aktif di URL yang tampil di atas."
Write-Host "========================================================" -ForegroundColor Cyan
