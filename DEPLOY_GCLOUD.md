# Panduan Deployment ke Google Cloud Run

Dokumen ini menjelaskan cara men-deploy aplikasi **Infimech Project Controls Workspace** ke **Google Cloud Run**.

---

## 📁 Berkas Deployment yang Disediakan

1. **[Dockerfile](file:///c:/code/workspace/Dockerfile)**:
   - *Multi-stage build*:
     - **Stage 1**: Membangun aset frontend statis (`client/dist`) menggunakan Vite.
     - **Stage 2**: Menggunakan image *Node.js 20 Alpine* yang sangat ringan, memasang dependensi backend, dan menyajikan API sekaligus frontend di port `8080`.
2. **[.dockerignore](file:///c:/code/workspace/.dockerignore)**:
   - Mencegah upload `node_modules`, log, dan file lokal ke Cloud Build.
3. **[deploy.ps1](file:///c:/code/workspace/deploy.ps1)**:
   - Script deployment otomatis untuk Windows PowerShell.
4. **[deploy.sh](file:///c:/code/workspace/deploy.sh)**:
   - Script deployment otomatis untuk Linux / macOS / Cloud Shell / Git Bash.

---

## 🛠️ Prasyarat Sebelum Menjalankan Script

1. Pastikan **Google Cloud SDK (`gcloud`)** sudah terpasang di komputer Anda.
2. Login ke akun Google Cloud Anda:
   ```bash
   gcloud auth login
   ```
3. Set project tujuan (jika belum diset):
   ```bash
   gcloud config set project NAMA_PROJECT_GCP_ANDA
   ```

---

## 🚀 Cara Menjalankan Deployment

### Opsi A: Menggunakan PowerShell (Windows)

Buka PowerShell di folder `c:\code\workspace`:

```powershell
.\deploy.ps1
```

### Opsi B: Menggunakan Bash / Cloud Shell / Git Bash

```bash
chmod +x deploy.sh
./deploy.sh
```

---

## ⚙️ Variabel Lingkungan (*Environment Variables*)

Script deploy sudah mengonfigurasikan variabel lingkungan default:
- `DATABASE_URL`: URL koneksi MySQL Hostinger.
- `JWT_SECRET`: Secret key untuk enkripsi token login.

Jika ingin mengubahnya di kemudian hari via konsol GCP:
Buka **Google Cloud Console** → **Cloud Run** → Pilih service **`infimech-workspace`** → **Edit & Deploy New Revision** → Tab **Variables & Secrets**.
