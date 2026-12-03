#!/bin/bash
# ========================================================
# Deploy Frontend Microservice ke Google Cloud Run
# ========================================================
set -e

SERVICE_NAME="infimech-workspace-frontend"
REGION="asia-southeast1"

echo "🚀 Memulai Deployment Frontend Microservice..."

gcloud run deploy "$SERVICE_NAME" \
    --source . \
    --region "$REGION" \
    --platform managed \
    --allow-unauthenticated \
    --memory 256Mi \
    --cpu 1 \
    --min-instances 0 \
    --max-instances 3

echo "🎉 Frontend Microservice berhasil di-deploy!"
