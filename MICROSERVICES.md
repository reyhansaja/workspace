# Arsitektur Microservices: Infimech Project Controls

Aplikasi kini telah dipisahkan secara bersih menjadi **2 Microservice Mandiri**:

```
workspace/
├── client/                     # 🌐 MICROSERVICE 1: FRONTEND
│   ├── src/
│   │   ├── styles/imxRevC.css # CSS asli murni template IMX RevC
│   │   └── app.js             # Logika aplikasi & API Client
│   ├── .env                   # Konfigurasi endpoint frontend
│   ├── Dockerfile             # Container Nginx mandiri
│   ├── nginx.conf             # Konfigurasi SPA web server
│   ├── deploy.ps1             # Script deploy mandiri frontend (PowerShell)
│   ├── deploy.sh              # Script deploy mandiri frontend (Bash)
│   ├── package.json
│   └── vite.config.js
│
└── server/                     # ⚙️ MICROSERVICE 2: BACKEND API
    ├── src/
    │   ├── controllers/       # Controller Workspace & Auth
    │   ├── middleware/        # JWT Auth Verification
    │   ├── routes/            # /api/auth & /api/workspace
    │   └── utils/db.js        # MySQL Database Pool
    ├── .env                   # DB Credentials & JWT Secret
    ├── Dockerfile             # Container Node 20 Alpine mandiri
    ├── deploy.ps1             # Script deploy mandiri backend (PowerShell)
    ├── deploy.sh              # Script deploy mandiri backend (Bash)
    ├── package.json
    └── index.js
```

---

## 🌐 1. Menjalankan Frontend Microservice Secara Mandiri

Masuk ke folder `client`:
```bash
cd c:\code\workspace\client
npm run dev
```
Frontend akan aktif di:
👉 **http://localhost:5173**

Vite dev server otomatis melakukan proxy `/api` ke backend (`http://localhost:5000`).

Jika ingin men-deploy frontend saja ke Cloud Run:
```powershell
cd c:\code\workspace\client
.\deploy.ps1
```

---

## ⚙️ 2. Menjalankan Backend Microservice Secara Mandiri

Masuk ke folder `server`:
```bash
cd c:\code\workspace\server
node index.js
```
API Backend akan aktif di:
👉 **http://localhost:5000**

Jika ingin men-deploy backend saja ke Cloud Run:
```powershell
cd c:\code\workspace\server
.\deploy.ps1
```

---

## 🎨 Perbaikan Tampilan (Layout Asli Dipulihkan)

1. **Sidebar Kiri & Header Dipulihkan**:
   - Seluruh sidebar navigasi (Width 238px, Navy `#102643`, logo INFIMECH, dan 8 menu tombol) tampil persis seperti template asli `Project Control IMX_RevC.html`.
   - Breadcrumb atas (`Workspace / Dashboard`, live date, avatar pengguna) tampil utuh.
2. **Sistem Login Berbasis Modal Dialog**:
   - Login sekarang menggunakan dialog modal popup modern (`<dialog id="loginDialog">`) dengan latar belakang *backdrop blur*.
   - **Tidak ada lagi manipulasi layout atau penghilangan sidebar**. Tampilan tetap kokoh, rapi, dan responsif.
