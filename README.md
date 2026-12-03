# Infimech EPC Project Controls Workspace

Aplikasi **Workspace EPC Project Controls** modern yang mengintegrasikan kapabilitas backend dan sistem autentikasi dari `infimech-erp` dengan sistem desain serta tata letak antarmuka dari `Project Control IMX_RevC.html`.

---

## 🌟 Fitur Utama & Modul (Sesuai Desain IMX RevC)

1. **Dashboard (`dashboardView`)**:
   - Welcome banner dinamis dengan progres pekerjaan terkini.
   - Ringkasan metrik: *Tugas Aktif, Belum Dimulai, Dalam Proses, Selesai*.
   - Donut Chart performa rata-rata progres proyek secara visual.
   - Kartu portofolio folder & proyek dengan progress bar per proyek.
   - Daftar prioritas pekerjaan mendesak (*Attention items*).

2. **Gantt Chart (`ganttView`)**:
   - Visualisasi timeline interaktif dengan skala waktu (*Hari, Minggu, Bulan*).
   - Penanda milestone dan penghubung relasi dependensi task (*predecessors*).
   - Dialog edit jadwal (tanggal mulai, selesai, dan dependensi).

3. **Project Tracking (`projectsView`)**:
   - Grid kartu proyek lengkap dengan status tahapan EPC (*Initiation, Engineering, Procurement, Construction, Commissioning, Closing*).
   - Ringkasan statistik proyek dan checklist capaian *Milestones*.
   - Modal editor proyek untuk memperbarui PIC, Client, Priority, Tanggal, dan Deskripsi.

4. **Pekerjaan (`progressView`)**:
   - Hierarki task multi-level berjenjang dinamis (*Task Level 1 -> Subtask Level 2 -> Sub-subtask Level 3 -> dst.*).
   - Checkbox dengan status progress instan dan cascading update.
   - Filter pencarian, folder, project, PIC, dan status.

5. **Register Dokumen (`registerView`)**:
   - Register pengendalian dokumen dengan tab mode (*SEMUA, IFR, IFA, IFC, AS-BUILT, TRANSMITTAL*).
   - Pencarian nomor dokumen, metadata revisi, dan status persetujuan.

6. **Catatan (`notesView`)**:
   - Catatan cepat & memo lapangan terorganisir berdasarkan kategori dan folder/proyek.

7. **Selesai (`doneView`)**:
   - Arsip tugas yang telah selesai dengan kemampuan *Restore* kembali ke daftar aktif.

8. **Tambah Baru (`inputView`)**:
   - Form pembuatan task dengan **Dynamic Tree Editor** (penambahan sub-level task tanpa batas).
   - Manajemen penambahan dan pembaruan folder kerja.

---

## 🚀 Cara Menjalankan Aplikasi

Aplikasi terdiri dari **Backend Express API** (port 5000) dan **Frontend Vite** (port 5173).

### Langkah 1: Jalankan Backend Server
Di terminal pertama, jalankan:

```bash
cd c:\code\workspace
node server/index.js
```
*(Backend aktif di http://localhost:5000)*

---

### Langkah 2: Jalankan Frontend (Vite Dev Server)
Di terminal kedua, jalankan:

```bash
cd c:\code\workspace\client
npm run dev
```
*(Atau cukup `npm run dev` dari folder utama workspace)*

Frontend akan aktif di:
👉 **http://localhost:5173**

Vite sudah otomatis terkonfigurasi melakukan reverse-proxy ke backend (`/api` -> `http://localhost:5000`), sehingga proses login dan sinkronisasi data berlangsung lancar.

---

## 🔐 Akun Login

Gunakan akun login yang sudah terdaftar pada Infimech ERP (misal: user dengan role `Superadmin`, `Admin`, atau `User`).
