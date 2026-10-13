
# Telecalling CRM

## Features
- Login Authentication
- Campaign Management
- Contact Upload
- In-process Async Queue Processing
- Vistara AI Voice Agent Integration
- Webhook Processing
- Reporting APIs
- React Frontend
- Express Backend

## Backend Setup

cd backend
npm install

### Database Setup
Configure your Supabase DATABASE_URL in backend/.env

### Prisma
npx prisma generate
npx prisma migrate dev

### Prisma Seed if needed
npx prisma db seed

### Start Backend
npm run dev

## Frontend Setup

cd frontend
npm install
npm run dev
