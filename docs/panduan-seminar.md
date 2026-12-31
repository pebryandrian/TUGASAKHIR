# Panduan Seminar — INVISUAL Work Management

Dokumen ini merangkum **semua fitur yang dibangun**, **alasan tiap keputusan**, dan
**bank pertanyaan dosen** untuk persiapan seminar/sidang. Sumber kebenaran tetap
`SPEC.md`; dokumen ini hanya ringkasan praktis untuk presentasi.

- Judul: Pembangunan Aplikasi Work Management Berbasis Web (Studi Kasus: Invisual Studio)
- Stack: Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 + Supabase (PostgreSQL, Auth, Storage)
- Aplikasi: https://invisual-five.vercel.app

---

## 1. Gambaran umum

| Pertanyaan | Jawaban inti |
|---|---|
| Aplikasi ini apa? | Work management berbasis web untuk studio kreatif Invisual Studio — mengelola proyek, kartu, tugas, anggota, dan alur kerja dari perencanaan sampai file kerja. |
| Masalah yang diselesaikan? | Koordinasi proyek studio tersebar di chat, spreadsheet, dan folder Drive; tidak ada satu tempat untuk status, penanggung jawab, tenggat, dan dokumen. |
| Metode? | Prototyping 6 tahap: Communication → Quick Plan → Modeling Quick Design → Construction → Deployment & Feedback. |
| Arsitektur singkat? | Browser (React) ⇄ Next.js (halaman + route API + proxy) ⇄ Supabase (PostgreSQL + Auth + Storage via API). RLS menjaga akses di database. |

### Alasan pilihan stack

| Pilihan | Alasan |
|---|---|
| Next.js (App Router) | Frontend dan backend dalam satu framework (route API, proxy/middleware, server component). |
| TypeScript | Kesalahan tipe tertangkap saat build; `typescript.ignoreBuildErrors` sengaja dihapus. |
| Supabase | PostgreSQL + Auth + Storage + RLS dalam satu layanan; tidak perlu server backend terpisah. |
| PostgreSQL + RLS | Data berelasi (project–task–subtask–comment); hak akses dikunci di database, bukan hanya di UI. |
| Tailwind CSS | Konsistensi tampilan dan responsif lebih cepat. |

---

## 2. Fitur dan alasan tiap fitur

### A. Autentikasi & keamanan (F1)

| Fitur | Yang dilakukan | Alasan |
|---|---|---|
| Registrasi, login, logout | Daftar nama/email/sandi; login; logout | Kebutuhan dasar; data harus terikat akun |
| Login lewat server (`POST /api/auth/signin`) | Kredensial divalidasi di server lalu diverifikasi Supabase; cookie sesi ditulis server | Sesuai Gambar 4.13; logika auth tidak hanya di klien |
| Remember me | Cookie 30 hari vs cookie sesi | Kebutuhan UX/laporan |
| Lupa & ubah kata sandi | Kirim tautan reset, set sandi baru | Kebutuhan F1 |
| Proteksi rute (`proxy.ts`) | `/home`, `/project/*`, `/profile`, `/dashboard` → redirect `/signin` bila belum login | Keamanan dasar; halaman tidak bisa dibuka tanpa sesi |
| Confirm email (Supabase) | Akun baru harus verifikasi email | Menghindari akun email palsu |
| Pembatasan pendaftar baru (Opsi C) | Akun baru berperan Member dan **tidak bisa** membuat workspace/project; harus diundang PM | Sebelumnya siapa pun yang daftar langsung jadi "PM" atas project sendiri dan bisa unggah ke Storage |
| Tombol Google hanya tampil bila provider aktif | Cek `/auth/v1/settings` → `external.google` | Tombol mati menyesatkan; lebih baik disembunyikan daripada klik ke error JSON |
| Validasi `next` di `/auth/confirm` | Hanya path relatif dengan origin sama | Mencegah open redirect (`next=@evil.com`) |
| `aria-label` input form | Nama input untuk pembaca layar | Aksesibilitas |

### B. Dashboard / Home (F2)

| Fitur | Alasan |
|---|---|
| Scope of Work: 5 scope (Client, Font, Marketplace, Studio Project, Mockup) + progres `selesai/total` | Ringkasan visual proyek per jenis pekerjaan studio (monitoring, Bab 4) |
| My Member (anggota yang terlibat + peran) | PM memantau tim; Member hanya melihat |
| Favorit (disimpan di DB) | Akses cepat proyek yang sering dibuka, ikut di perangkat lain |
| History (recent projects) | Navigasi cepat |
| Pencarian, filter, sort | Data 31 project perlu navigasi efisien |
| Workspace selector | Memisahkan proyek per workspace/tahun |

### C. Pengelolaan proyek, kartu, grup, status (F3, F5, F7, F8, F15)

| Fitur | Alasan |
|---|---|
| CRUD project/kartu (nama, deskripsi, jadwal, scope) | Inti manajemen proyek |
| Validasi nama wajib, tenggat ≥ tanggal mulai | Validasi UC-01 |
| Arsip proyek | Proyek selesai tidak mengganggu daftar aktif tapi tetap tersimpan |
| Grup tugas + warna (dipilih PM) | Pengelompokan pekerjaan; warna sesuai Tabel 3.5 #11 |
| 4 status baku `To Do → In Progress → Review → Done` + kelola label (PM) | Selaras dengan kolom Kanban di skripsi |
| Workspace (buat, ubah nama, hapus) khusus PM | Mencegah Member mengubah struktur |

### D. Tugas & subtask (F4, F6)

| Fitur | Alasan |
|---|---|
| Tugas: nama, deskripsi, prioritas, tenggat, status, penanggung jawab, grup | Atribut wajib Tabel 4.1 |
| Subtask bertingkat + meta (assignee/status/tenggat/prioritas) | Pemecahan pekerjaan; Tabel 3.5 #3–4 |
| Tanggal disimpan tanpa geser zona waktu (`localISODate`) | Memperbaiki bug "15 Des" tersimpan "14 Des" akibat konversi UTC |
| Pemilih tanggal kalender | Memperbaiki bug 4 tanggal tetap 2025 |
| Panel Detail Tugas | Ubah atribut, subtask, komentar, lampiran dalam satu tempat |

### E. Tampilan proyek

| Fitur | Alasan |
|---|---|
| Main Table (Item, Person, Status, Date, Files, Notes) | Wireframe 4.15 |
| Calendar (Month/Agenda) | Wireframe 4.16; deadline per tanggal |
| Doc editor blok + autosave ke JSONB | Wireframe 4.17 |
| Kanban drag & drop | Fitur wajib F3; status tersimpan ke `tasks.status_id` |
| Gantt & Chart | Wireframe 4.19–4.20 |

### F. Komentar, notifikasi, lampiran (F12)

| Fitur | Alasan |
|---|---|
| Komentar bertingkat + suka + mention | Kolaborasi di dalam tugas |
| Notifikasi (4 tab + badge undangan) | Pengguna tahu ada aktivitas tanpa cek manual |
| Lampiran file unggah (`task-attachments`) + lampiran tautan (Google Drive) | F12; tautan penting untuk berkas besar |
| Batas hapus komentar/subtask | Member tidak boleh menghapus pekerjaan orang lain — dijaga di RLS |

### G. Anggota & hak akses (F4, F6, F13, UC-02)

| Fitur | Alasan |
|---|---|
| Halaman Anggota Proyek | Undang via email, pilih peran, ubah peran, keluarkan anggota |
| Undangan `invited → active` | Pengguna harus setuju dulu; muncul di notifikasi |
| Peran per project (`project_members.role`) | Satu orang bisa PM di proyek A dan Member di proyek B |
| RLS berbasis keanggotaan | Menyembunyikan tombol saja tidak cukup: token login bisa memanggil Supabase langsung |
| Pengetatan bertahap (restrict deletes, security hardening, Opsi C) | Setiap celah ditutup lewat migrasi idempoten |

### H. Profil (F14)

| Fitur | Alasan |
|---|---|
| Ubah nama, foto (`avatars`), ganti kata sandi | Kebutuhan F14; foto memudahkan identifikasi |

### Fitur tambahan di luar Bab 4 (jujur sebagai tambahan)

Editor Doc, kolom Files/Notes, History, arsip proyek, lampiran tautan, favorit, dan
alur undangan (terima/tolak). Semuanya pendukung dan tidak mengurangi pemenuhan F1–F15
(lihat `docs/audit-konsistensi-laporan.md` §7).

---

## 3. Keputusan teknis & alasan

| Keputusan | Alasan |
|---|---|
| RLS di semua tabel | Anon ditolak (`42501`); hanya anggota aktif yang bisa baca; hanya PM yang boleh menulis struktur |
| PM = pemilik project atau `project_members.role='project_manager'` | Sederhana dan tanpa jalur eskalasi (tidak memakai `profiles.role`) |
| Migrasi idempoten | Aman dijalankan ulang dan memperbaiki kondisi yang terlanjur rusak |
| `proxy.ts` | Refresh sesi dan proteksi rute terpusat |
| Tanggal lokal (`localISODate`) | Menghindari bug zona waktu |
| 4 status baku | Konsisten dengan skripsi; label kustom hanya pelengkap |
| `scripts/check-setup.mjs` dan `db-check.mjs` | Kesiapan database (kolom, RPC, bucket, RLS) diverifikasi nyata, bukan diasumsikan |
| CI GitHub Actions (`npm ci`, `tsc --noEmit`, `next build`) | Menjaga kualitas otomatis |

---

## 4. Bank pertanyaan dosen

1. **Kenapa Supabase, bukan MySQL/Firebase?** — PostgreSQL relasional cocok untuk data berelasi; Auth + Storage + RLS terintegrasi; tanpa backend terpisah.
2. **Bagaimana memastikan Member tidak bisa mengubah data PM?** — RLS: policy INSERT/UPDATE/DELETE memeriksa `invisual_is_project_manager()`; diuji langsung dengan token Member (ditolak) dan uji UI.
3. **Kenapa peran di keanggotaan proyek, bukan di tabel user?** — Peran berbeda bisa berlaku di proyek berbeda.
4. **Kalau tombol disembunyikan tapi API dipanggil langsung?** — Penolakan sesungguhnya ada di database (RLS); menyembunyikan tombol hanya UX.
5. **Cara menguji?** — `tsc --noEmit`, `next build`, `check-setup.mjs`, `db-check.mjs`, uji UI Edge headless per peran, dan 16 skenario Black Box laporan.
6. **Kenapa tanggal sempat salah?** — `toISOString()` mengubah waktu lokal ke UTC; diperbaiki dengan komponen tanggal lokal.
7. **Kenapa tombol Google tidak tampil?** — Provider Google belum diaktifkan di Supabase; aplikasi menyembunyikannya agar tidak error, dan tombol muncul otomatis bila provider aktif.
8. **Beda PM dan Member?** — PM mengelola proyek/workspace/grup/status/tugas/anggota/peran. Member membaca proyeknya, mengubah status/tugas miliknya, berkomentar, favorit, keluar proyek.
9. **Fitur paling penting?** — Hak akses berlapis (UI + lapisan data + RLS) dan alur kerja lengkap yang semuanya tersambung ke database nyata.
10. **Keterbatasan penelitian?** — Belum ada uji otomatis/unit, belum ada paginasi untuk data sangat besar, notifikasi belum real-time, uji beban belum dilakukan, SMTP belum dikonfigurasi untuk produksi publik.
11. **Kenapa ada `SPEC.md` dan dokumen audit?** — Menjaga kode dan laporan tetap sinkron; temuan dan migrasi tercatat sebagai bukti proses.
12. **Kalau data bertambah besar?** — Relasi dan index sudah ada; paginasi dan caching menjadi pengembangan selanjutnya.

---

## 5. Kalimat pembuka presentasi fitur

> "Aplikasi ini menyelesaikan masalah koordinasi proyek studio: proyek, tugas, subtask,
> tenggat, dokumen, dan diskusi ada dalam satu tempat, dengan dua peran — Project Manager
> yang mengelola struktur dan Member yang mengerjakan tugasnya. Hak akses tidak hanya
> disembunyikan di tampilan tetapi dikunci di database melalui Row Level Security, sehingga
> aman meskipun API dipanggil langsung. Alur kerja mencakup Main Table, Kanban drag & drop,
> Calendar, Doc dengan autosave, serta Gantt & Chart, semuanya tersimpan di PostgreSQL
> melalui Supabase."

---

## 6. Bukti verifikasi terakhir (31 Desember 2026)

| Pemeriksaan | Hasil |
|---|---|
| `npx tsc --noEmit` | Bersih |
| `npx next build` | Sukses (pemeriksaan tipe aktif) |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `node scripts/check-setup.mjs` | `SEMUA SIAP` |
| `node scripts/db-check.mjs` | `PASS` (termasuk uji akun baru ditolak membuat workspace/project) |
| Uji UI Edge headless | PM 12/12, Member 4/4, Opsi C 6/6, Google/error tautan 3/3 — 0 error konsol |
| Production | `/signin` 200, `/home` 307 tanpa sesi, login PM `{"ok":true,...}` |
