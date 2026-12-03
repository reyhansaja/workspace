#!/bin/bash
# ========================================================
# Script Deploy ke Google Cloud Run
# ========================================================

set -e

# Konfigurasi Default (Silakan sesuaikan sesuai project GCP Anda)
SERVICE_NAME="infimech-workspace"
REGION="asia-southeast1" # Jakarta / Singapore
DATABASE_URL="mysql://u533684840_erpinf:Infimech.web123@srv2092.hstgr.io:3306/u533684840_erpinfimech"
JWT_SECRET="infimech_erp_secret_2026_xK9mP"

echo "========================================================"
echo "🚀 Memulai Deployment ke Google Cloud Run"
echo "========================================================"
echo "Service Name : $SERVICE_NAME"
echo "Region       : $REGION"
echo "========================================================"

# 1. Pastikan gcloud CLI terpasang dan login
if ! command -v gcloud &> /dev/null; then
    echo "❌ Error: gcloud CLI belum terpasang di sistem ini."
    echo "Silakan install Google Cloud SDK: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

# 2. Cek Project ID aktif
PROJECT_ID=$(gcloud config get-value project 2>/dev/null)
if [ -z "$PROJECT_ID" ]; then
    echo "⚠️ Belum ada project GCP yang dipilih."
    read -p "Masukkan GCP Project ID Anda: " PROJECT_ID
    gcloud config set project "$PROJECT_ID"
fi
echo "✅ Menggunakan Project ID: $PROJECT_ID"

# 3. Deploy langsung menggunakan Source-based Cloud Build ke Cloud Run
echo "📦 Mengunggah source code dan membangun image di Cloud Build..."

gcloud run deploy "$SERVICE_NAME" \
    --source . \
    --region "$REGION" \
    --platform managed \
    --allow-unauthenticated \
    --set-env-vars DATABASE_URL="$DATABASE_URL",JWT_SECRET="$JWT_SECRET" \
    --memory 512Mi \
    --cpu 1 \
    --min-instances 0 \
    --max-instances 5

echo "========================================================"
echo "🎉 Deployment Berhasil!"
echo "Aplikasi Anda sekarang aktif di URL yang ditampilkan di atas."
echo "========================================================"
