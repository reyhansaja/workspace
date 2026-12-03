# Rencana Implementasi: Aplikasi Workspace EPC Project Controls (IMX RevC)

Dokumen ini merinci rencana arsitektur dan langkah-langkah implementasi aplikasi **Workspace Project Controls** yang menggabungkan fungsionalitas dan backend dari `infimech-erp` dengan sistem desain serta tata letak antarmuka dari template `Project Control IMX_RevC.html`.

---

## 1. Ringkasan & Prinsip Utama

1. **Desain Merujuk Penuh pada Template HTML**:
   - Mengadopsi styling, tata letak sidebar & main view, color scheme (Navy `#002D72`, Safety Orange `#F28C28`, Light Slate `#f5f7fb`, Border `#e3e8ef`, Success `#198754`), serta komponen visual yang ada di `Project Control IMX_RevC.html`.
   - Mengintegrasikan seluruh 8 view utama:
     - **Dashboard** (`dashboardView`)
     - **Gantt Chart** (`ganttView`)
     - **Project Tracking** (`projectsView`)
     - **Pekerjaan / Tasks Hierarchy** (`progressView`)
     - **Register Dokumen** (`registerView`)
     - **Catatan / Notes** (`notesView`)
     - **Selesai / Completed Archive** (`doneView`)
     - **Tambah Baru / Dynamic Tree Editor** (`inputView`)
2. **Database Non-Destruktif**:
   - **TIDAK mengganti database** dan **TIDAK mengubah** struktur tabel yang sudah digunakan sistem ERP lain.
   - Menggunakan database eksisting MySQL (`u533684840_erpinfimech`).
   - Bila ada fitur spesifik dari template HTML yang membutuhkan atribut baru (seperti *EPC Stage*, *Client Name*, *Milestones JSON*, *Gantt Predecessors*, dan *Document Register*), hanya dilakukan penambahan kolom baru secara nullable (`ADD COLUMN IF NOT EXISTS`) atau pembuatan tabel pendukung baru (`CREATE TABLE IF NOT EXISTS`) yang sepenuhnya terisolasi dan aman.
3. **Autentikasi Tetap Sesuai infimech-erp**:
   - Menggunakan mekanisme autentikasi eksisting `infimech-erp`: tabel `User` & `Role`, verifikasi password via `bcrypt`, dan tokenisasi `JWT`.
   - Endpoint login tetap `/api/auth/login` dan `/api/auth/me`.
   - Tampilan login disesuaikan dengan tema visual IMX Project Controls yang modern dan elegan.

---

## 2. Analisis Kebutuhan Desain vs Database Eksisting

### A. Skema Desain Visual (`Project Control IMX_RevC.html`)
- **Header & Sidebar Kiri**:
  - Logo/Brandline: **INFIMECH - PROJECT CONTROLS**
  - Status badge: "WORKSPACE - Ruang kerja terhubung ke Database"
  - Menu Navigasi interaktif:
    - 📊 **Dashboard**
    - 📅 **Gantt Chart**
    - 📁 **Project Tracking**
    - ☑️ **Pekerjaan**
    - 📑 **Register Dokumen**
    - 📝 **Catatan** (dengan badge counter real-time)
    - ✔️ **Selesai** (dengan badge counter real-time)
    - ➕ **Tambah Baru**
  - Profil User aktif & Tombol Logout.

### B. Analisis Database & Rencana Alter Column (Aman & Non-Destruktif)

| Entitas | Status di DB Eksisting | Tambahan Kolom yang Diperlukan (Nullable) | Keterangan |
| :--- | :--- | :--- | :--- |
| **User & Role** | Sudah ada (`User`, `Role`) | *Tidak ada perubahan* | Autentikasi dan hak akses login tetap sama. |
| **folders** | Sudah ada (`id`, `name`, `user_id`, `invite_token`, `created_at`) | `description` TEXT NULL | Menyimpan deskripsi folder seperti pada form input template. |
| **projects** | Sudah ada (`id`, `name`, `title`, `description`, `folder_id`, `status`, `assignedToId`) | `client` VARCHAR(255) NULL<br>`stage` VARCHAR(50) NULL DEFAULT 'Initiation'<br>`priority` VARCHAR(20) NULL DEFAULT 'Medium'<br>`milestones` TEXT NULL<br>`start_date` DATE NULL<br>`due_date` DATE NULL | Untuk mendukung Project Tracking Card, EPC Stages (Initiation, Engineering, Procurement, Construction, Commissioning, Closing), dan Milestones. |
| **tasks** | Sudah ada (`id`, `project_id`, `title`, `description`, `status`, `deadline`, `progress`, `priority`, dsb.) | `gantt_start` DATE NULL<br>`gantt_finish` DATE NULL<br>`predecessors` TEXT NULL | Untuk mendukung Gantt Chart timeline & ketergantungan task. |
| **subtasks** | Sudah ada (`id`, `task_id`, `parent_id`, `level`, `title`, `description`, `deadline`, `is_done`, `assignedToId`) | *Sudah lengkap dan cocok!* | Sudah mendukung hierarki tak terbatas (Level 1, Level 2, Level 3). |
| **notes** | Sudah ada (`id`, `title`, `content`, `category`, `created_by`, `created_at`, `updated_at`) | `folder_id` INT(11) NULL<br>`project_id` INT(11) NULL | Agar catatan dapat difilter berdasarkan folder dan project. |
| **project_documents** | Belum ada (atau terserak di proof_documents) | *Tabel baru mandiri* (`CREATE TABLE IF NOT EXISTS project_documents (...)`) | Untuk modul *Register Dokumen* (IFR, IFA, IFC, As-Built, Transmittal) tanpa mengotak-atik tabel tasks. |

---

## 3. Arsitektur Aplikasi

```
workspace/
├── server/                    # Node.js + Express Backend API
│   ├── .env                   # Koneksi DB MySQL & JWT_SECRET
│   ├── index.js               # Entry point Express API
│   ├── scripts/
│   │   └── alter_tables.js    # Skrip aman untuk menambahkan kolom baru
│   └── src/
│       ├── controllers/       # Auth, Project, Task, Gantt, Note, Document
│       ├── middleware/        # JWT auth verifyToken & checkPermission
│       ├── routes/            # /api/auth, /api/workspace, /api/documents
│       └── utils/             # Database connection pool (mysql2)
│
└── client/                    # React + Vite Frontend
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx            # Routing & Auth Guard
        ├── context/           # AuthContext (login, user state, logout)
        ├── styles/
        │   └── imxRevC.css    # Gaya CSS lengkap dari Project Control IMX_RevC.html
        ├── components/
        │   ├── Header.jsx     # Header & Sidebar IMX
        │   ├── TreeEditor.jsx # Dynamic Level Task Hierarchy Editor
        │   └── Dialogs/       # Modal Project, Gantt Edit, Attachment Preview
        └── views/
            ├── LoginView.jsx      # Halaman Login gaya IMX
            ├── DashboardView.jsx  # Overview progress, folder cards, attention items
            ├── GanttView.jsx      # Gantt Chart interaktif
            ├── ProjectsView.jsx   # Project tracking cards & modal editor
            ├── ProgressView.jsx   # Hierarki pekerjaan & checklist
            ├── RegisterView.jsx   # Register dokumen (IFR, IFA, IFC, dsb)
            ├── NotesView.jsx      # Catatan cepat & memo
            ├── DoneView.jsx       # Arsip tugas selesai & restore
            └── InputView.jsx      # Form tambah task & manajemen folder
```

---

## 4. Tahapan Rencana Kerja (Step-by-Step Implementation)

### Tahap 1: Setup Fondasi & Script Migrasi Non-Destruktif
- Menyiapkan struktur proyek backend dan frontend di folder workspace.
- Membuat skrip `alter_tables.js` yang memeriksa kolom terlebih dahulu menggunakan `INFORMATION_SCHEMA.COLUMNS` sebelum mengeksekusi penambahan kolom, sehingga aman 100% dan idempoten (tidak merusak data eksisting).
- Menyiapkan variabel lingkungan `.env` dengan kredensial database dari `infimech-erp`.

### Tahap 2: Backend API & Autentikasi
- Mengimplementasikan modul autentikasi:
  - `POST /api/auth/login` (verifikasi `bcrypt` + `jsonwebtoken`).
  - `GET /api/auth/me` (profil pengguna aktif).
- Mengimplementasikan endpoint workspace terpadu:
  - **Folders**: CRUD folder & list members.
  - **Projects**: CRUD project beserta update stage, client, priority, dan milestones.
  - **Tasks & Subtasks**:
    - `GET /api/workspace/tasks` (mengambil hierarki task beserta subtask berjenjang).
    - `POST /api/workspace/tasks` (membuat task dengan pohon level hierarki dinamis).
    - `PUT /api/workspace/tasks/:id` (update status, timeline, atau detail).
    - `PUT /api/workspace/subtasks/:id/toggle` (toggle checklist dengan efek cascading).
  - **Gantt**: Endpoint update jadwal mulai/selesai & predecessor.
  - **Documents**: CRUD register dokumen dengan filter purpose (IFR, IFA, IFC, AS-BUILT, TRANSMITTAL).
  - **Notes**: CRUD catatan yang berasosiasi dengan folder/project.

### Tahap 3: Desain & Tampilan Frontend (CSS IMX RevC)
- Mengekstrak seluruh CSS spesifik dari `Project Control IMX_RevC.html` (59.000 karakter styling) ke dalam file stylesheet terstruktur (`imxRevC.css`).
- Memastikan token CSS `:root` (`--blue`, `--orange`, `--bg`, `--line`, `--muted`, `--green`) terpasang rapi.
- Membangun layout sidebar persis seperti template dengan dukungan navigasi responsif untuk desktop dan mobile.

### Tahap 4: Implementasi Halaman Login
- Halaman Login berkonsep IMX EPC Controls (warna navy & orange) dengan form username/password, tombol masuk, dan handling status pending approval.
- Menyimpan JWT token ke `localStorage` dan inisialisasi sesi login pada `AuthContext`.

### Tahap 5: Implementasi Modul-Modul Utama
1. **Dashboard View**:
   - Donut chart overall progress berbasis SVG/CSS conic gradient.
   - Kartu metrik: Project Aktif, Tugas Berjalan, Butuh Perhatian, Dokumen Pending.
   - Folder grid cards dengan mini project progress track.
   - List tugas mendesak (*Attention Items*).
2. **Pekerjaan (Progress View)**:
   - Rendering hierarki pohon (Task Level 1 -> Subtask Level 2 -> Sub-subtask Level 3).
   - Checkbox toggle dengan pembaruan progress instan.
   - Filter folder, project, PIC, dan status.
   - Expand/Collapse All groups.
3. **Gantt Chart View**:
   - Skala waktu: Hari, Minggu, Bulan.
   - Visualisasi timeline bar, milestone, dan panah dependensi (predecessors).
   - Modal edit jadwal dan durasi.
4. **Project Tracking View**:
   - Grid kartu proyek dengan badge EPC Stage (*Initiation, Engineering, Procurement, Construction, Commissioning, Closing*).
   - Checklist ringkasan milestones.
   - Modal editor proyek lengkap.
5. **Register Dokumen View**:
   - Filter tab mode (SEMUA, IFR, IFA, IFC, AS-BUILT, TRANSMITTAL).
   - Tabel dokumen proyek dengan metadata revisi dan status.
   - Dialog preview dan pencarian dokumen.
6. **Catatan (Notes View) & Selesai (Done View)**:
   - Manajemen catatan cepat berlabel kategori dan folder.
   - Arsip tugas selesai dengan tombol *Restore* kembali ke antrean aktif.
7. **Tambah Baru (Input View)**:
   - Dynamic Tree Editor yang memungkinkan pengguna menambah subtask hingga level terdalam secara interaktif.
   - Manajemen penambahan folder baru.

### Tahap 6: Pengujian & Validasi
- Pengujian koneksi database langsung tanpa error skema.
- Pengujian login dengan akun dari database eksisting.
- Validasi fungsionalitas CRUD pada setiap view dan sinkronisasi data antar modul.

---

## 5. Ringkasan Kepatuhan terhadap Instruksi User

| Permintaan User | Solusi yang Diterapkan |
| :--- | :--- |
| **Aplikasi workspace seperti folder infimech-erp** | Seluruh logika backend, hierarki task, subtask, folder, user, dan role mengacu pada kapabilitas IT projects & workspace `infimech-erp`. |
| **Desain merujuk pada html yang ada disini** | Seluruh tampilan, tata letak, warna, ikon, dan komponen UI mengacu persis pada `Project Control IMX_RevC.html`. |
| **Tanpa mengganti db (hanya tambah kolom baru jika perlu)** | Database MySQL `u533684840_erpinfimech` digunakan langsung tanpa modifikasi atau penghapusan tabel lama; kolom baru ditambahkan secara aman & nullable. |
| **Login tetap seperti pada infimech-erp** | Sistem autentikasi menggunakan controller auth yang kompatibel dengan akun user, password hash bcrypt, role, dan token JWT eksisting. |
