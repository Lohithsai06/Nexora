# NEXORA Development Guide

## Prerequisites
- Node.js 20+ and npm
- MongoDB Community Server running locally on `127.0.0.1:27017`

## Installation
From `D:\All projects\Nexora\Admin`:
```bash
npm install
npm run install:all
```

## Environment Configuration
- Backend: `Admin/server/.env` (copy from `Admin/server/.env.example`, set a strong `JWT_SECRET`).
- Website: `Admin/website/.env.local` (`NEXT_PUBLIC_API_URL=http://localhost:5000`, `NEXT_PUBLIC_SOCKET_URL=http://localhost:5000`).

## One-Command Startup
From `D:\All projects\Nexora\Admin`:
```bash
npm run dev
```
This starts:
- **Central Backend**: `http://localhost:5000` (bound on `0.0.0.0:5000`)
- **Admin Website**: `http://localhost:3000`

## Default Initial Admin Login
Seeded automatically on first startup if the `admins` collection is empty:
- **Email**: `admin@nexora.local`
- **Password**: `Admin@123`
