#!/bin/bash

# ==============================================================================
# Production Deployment Script for Alpflow
# ==============================================================================
# This script runs directly on the VPS / EC2 instances.
# Deploys the Alpflow API + In-Process Queue Workers and builds Frontend assets.
#
# Usage:
#   ./deploy.sh
# ==============================================================================

# Exit immediately if any command exits with a non-zero status
set -e

# Determine the directory where this script is located dynamically
PROJECT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
BACKEND_PM2_NAME="alpflow-api"

echo "========================================="
echo "🚀 Starting Production Deployment for Alpflow"
echo "👉 Target PM2 App: $BACKEND_PM2_NAME"
echo "========================================="

# Navigate to project root directory
cd "$PROJECT_DIR"

# Safety Guard: Ensure .env exists
if [ ! -f backend/.env ]; then
  echo "❌ SAFETY ERROR: backend/.env not found! Please create backend/.env before running deploy.sh."
  exit 1
fi

# Safety Guard: Ensure production script is not executed against staging environment
if grep -q "alpflow_staging" backend/.env 2>/dev/null; then
  echo "❌ SAFETY ERROR: Production script detected staging database reference in backend/.env!"
  exit 1
fi

# 1. Pull latest code from repository
echo -e "\n📥 Step 1: Pulling latest changes from git..."
git reset --hard HEAD
git pull origin main

# 2. Build and Deploy Backend dependencies
echo -e "\n🔧 Step 2: Setting up Backend dependencies & Prisma..."
cd backend
npm install --omit=dev --prefer-offline --no-audit
npx prisma generate
npx prisma migrate deploy
cd "$PROJECT_DIR"

# 3. Build Frontend Vite Assets (compiled into backend/public)
echo -e "\n🎨 Step 3: Compiling Frontend Vite Assets..."
echo "  Cleaning backend/public folder for fresh build..."
rm -rf backend/public
cd frontend
npm install --prefer-offline --no-audit
NODE_OPTIONS="--max-old-space-size=768" npm run build
cd "$PROJECT_DIR"

# 4. Restart Process Manager in PM2
echo -e "\n🔄 Step 4: Restarting PM2 Node.js process ($BACKEND_PM2_NAME)..."
cd backend
if pm2 describe "$BACKEND_PM2_NAME" > /dev/null 2>&1; then
  echo "  Restarting existing PM2 Server: $BACKEND_PM2_NAME..."
  pm2 restart "$BACKEND_PM2_NAME" --update-env
else
  echo "  Starting new PM2 Server: $BACKEND_PM2_NAME..."
  pm2 start src/server.js --name "$BACKEND_PM2_NAME" --time
fi
cd "$PROJECT_DIR"

echo -e "\n========================================="
echo "✅ Alpflow Deployment Completed Successfully!"
echo "========================================="
pm2 status

# 5. Send Deployment Notification Email via Resend
echo -e "\n📧 Step 5: Sending Production Deployment Notification Email..."
if [ -f backend/scripts/notify-deployment.js ]; then
  node backend/scripts/notify-deployment.js --env=production --status=success || echo "⚠️ Warning: Failed to send deployment email notification"
fi
