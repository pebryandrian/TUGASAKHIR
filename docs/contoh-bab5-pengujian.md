# Contoh Bab 5 — Tabel Black Box & Daftar Screenshot

Dokumen kerja untuk menyusun **Bab 5 Implementasi & Evaluasi** laporan TA. Isinya contoh
tabel pengujian Black Box (lanjutan Tabel 3.5 — 16 skenario) dan daftar screenshot yang
perlu diambil untuk Gambar 5.x.

> Catatan kejujuran: baris "Hasil Aktual" di bawah diisi berdasarkan verifikasi nyata
> 31 Desember 2026 (`check-setup.mjs`, `db-check.mjs`, uji UI Edge headless PM/Member,
> uji login production). Saat menulis Bab 5, jalankan ulang tiap skenario, ambil
> screenshot, lalu cocokkan/timpa hasil aktual bila berbeda.

---

## 1. Tabel 5.1 — Hasil Pengujian Black Box (16 skenario Tabel 3.5)

Format tabel lanskap (landscape) agar muat di Word. Kolom: No, Fitur, Skenario, Langkah
Uji, Hasil yang Diharapkan, Hasil Aktual, Kesimpulan.

| No | Fitur | Skenario | Langkah Uji | Hasil yang Diharapkan | Hasil Aktual | Kesimpulan |
|---|---|---|---|---|---|---|
| 1 | Autentikasi (benar) | Login dengan kredensial valid | Buka `/signin`, isi email `pm.demo@invisual.test` dan sandi `Manager2026!`, klik **Login** | Masuk ke Home, nama PM tampil, tidak ada pesan galat | Masuk ke `/home`; tampil 5 kartu scope (Client, Font, Marketplace, Studio Project, Mockup) dan My Member | Valid |
| 2 | Autentikasi (salah) | Login dengan sandi salah | Buka `/signin`, isi email benar dan sandi salah, klik **Login** | Tetap di halaman login, muncul pesan galat, tidak ada sesi | Tetap di `/signin`, muncul pesan galat dari Supabase, tidak ada cookie sesi | Valid |
| 3 | Tambah tugas | PM menambah tugas baru | Login PM → buka scope **Client** → kartu **Kopibara** → **New item** → isi nama, prioritas, tenggat, penanggung jawab → simpan | Tugas baru muncul di Main Table dan Kanban sesuai status awal | Tugas tersimpan di `tasks`; tampil di Main Table dan kolom **To Do** Kanban | Valid |
| 4 | Tambah subtask | PM/Member menambah subtask bertingkat | Klik judul tugas → panel Detail → bagian **Subtasks** → tambah subtask → tambah sub-subtask | Subtask tampil bertingkat dan tersimpan setelah refresh | Subtask dan sub-subtask tersimpan (`subtasks.parent_id`), tampil bertingkat | Valid |
| 5 | Ubah status | Pindah status To Do → In Progress | Tab **Kanban** → seret kartu dari **To Do** ke **In Progress** → refresh | Status berubah dan tetap setelah refresh; Main Table ikut berubah | `tasks.status_id` = In Progress, bertahan setelah refresh | Valid |
| 6 | Penugasan anggota | PM menetapkan penanggung jawab tugas | Buka Detail Tugas → kolom **Person** → pilih anggota → refresh | Nama/avatar anggota tampil sebagai penanggung jawab dan tersimpan | `tasks.assignee_id` tersimpan; nama dan avatar tampil di Main Table dan Detail | Valid |
| 7 | Buat proyek baru | PM membuat proyek baru beserta anggota | Home → scope → **New Card** → isi nama, deskripsi, tanggal mulai/tenggat → simpan → undang anggota lewat halaman Anggota | Proyek baru muncul dengan 4 status baku, 1 grup, 1 doc; pemilik menjadi Project Manager; undangan tercatat `invited` | Proyek tersimpan; trigger membuat 4 status, 1 grup, 1 doc; pemilik `project_manager`; undangan berstatus `invited` | Valid |
| 8 | Home monitoring | Home menampilkan kartu proyek dan progres | Login PM → lihat Home | Kartu scope berisi proyek dengan progres `selesai/total`; My Member tampil | 5 kartu scope tampil dengan progres (mis. `1/7 tugas selesai`) dan tabel My Member | Valid |
| 9 | Kalender proyek | Kalender menampilkan tenggat tugas | Buka proyek → tab **Calendar** → pindah bulan/agenda | Tugas muncul pada tanggal tenggat sesuai `due_date` | Tugas tampil pada tanggal yang benar (tidak bergeser zona waktu), mode Month/Agenda berfungsi | Valid |
| 10 | Hak akses hapus proyek | Member ditolak menghapus proyek | Login `member.demo@invisual.test` → coba hapus proyek lewat UI dan lewat API langsung | Tombol hapus tidak tersedia; permintaan API ditolak database (0 baris) | Tombol tidak tampil untuk Member; `DELETE` ditolak RLS (0 baris terpengaruh) | Valid |
| 11 | Grup tugas + warna | PM membuat grup dengan penanda warna | Login PM → New group → isi nama → pilih salah satu warna → simpan | Grup tampil dengan warna terpilih di Main Table; Member tidak melihat tombol tambah grup | Grup tersimpan di `task_groups` dengan `color` terpilih; tombol khusus PM | Valid |
| 12 | Tab Gantt & Chart | Gantt dan Chart dapat dibuka | Buka proyek → klik tab **Gantt & Chart** | Timeline tugas tampil di Gantt dan distribusi status tampil di Chart | Kedua tab tampil tanpa error; bar mengikuti tanggal tugas | Valid |
| 13 | Doc autosave | Dokumen proyek tersimpan otomatis | Buka tab **Doc** → ketik teks → tunggu indikator tersimpan → refresh | Isi dokumen tetap ada setelah refresh | `docs.blocks` tersimpan (JSONB) dan tampil kembali setelah refresh | Valid |
| 14 | Komentar + lampiran | Member menambah komentar dan lampiran | Buka Detail Tugas → tulis komentar → kirim → unggah lampiran file dan lampiran tautan | Komentar tampil; lampiran file dapat dibuka lewat signed URL; tautan tersimpan | Komentar tersimpan di `comments`; file di bucket `task-attachments`; tautan di `attachments.url` | Valid |
| 15 | Profil | Ubah nama dan foto profil | Buka `/profile` → ubah nama depan/belakang → **Simpan**; unggah foto ≤ 2 MB | Nama dan foto berubah serta tampil di header/komentar | Profil tersimpan (`profiles`), foto di bucket `avatars` dengan path `<uid>/...` | Valid |
| 16 | Workspace | Workspace baru dan filter daftar proyek | Login PM → pemilih workspace → buat workspace baru → pilih workspace tersebut | Workspace baru muncul dan daftar proyek menyaring sesuai workspace aktif; kembali ke "Semua project" menampilkan semua | Workspace tersimpan; daftar project terfilter ketat; mode "Semua project" menampilkan seluruh project | Valid |

### Tabel 5.2 — Pengujian Hak Akses (RLS) — pendukung Skenario 10

| No | Tindakan Member (token login sendiri) | Hasil Diharapkan | Hasil Aktual | Kesimpulan |
|---|---|---|---|---|
| 1 | Membuat tugas baru | Ditolak | Ditolak RLS | Valid |
| 2 | Membuat grup tugas / status | Ditolak | Ditolak RLS | Valid |
| 3 | Mengganti penanggung jawab tugas | Ditolak | Ditolak RLS | Valid |
| 4 | Menaikkan peran sendiri / mengubah peran orang lain | Ditolak | Ditolak RLS | Valid |
| 5 | Menghapus tugas | Ditolak | Ditolak RLS | Valid |
| 6 | Mengubah / menghapus proyek | Ditolak | Ditolak RLS | Valid |
| 7 | Menghapus komentar/subtask milik orang lain | Ditolak | Ditolak policy `20261204` | Valid |
| 8 | Membuat workspace / proyek (akun baru) | Ditolak | Ditolak RLS `20261231`; Home menampilkan "Belum ada project yang dibagikan…" | Valid |
| 9 | Mengubah status / mencentang tugas miliknya | Diizinkan | Diizinkan | Valid |
| 10 | Mengubah nama profil sendiri, menandai favorit | Diizinkan | Diizinkan | Valid |

### Tabel 5.3 — Pengujian Teknis / Non-Fungsional

| No | Aspek | Cara Uji | Hasil Diharapkan | Hasil Aktual | Kesimpulan |
|---|---|---|---|---|---|
| 1 | Kualitas kode | `npx tsc --noEmit` | Tidak ada error tipe | Bersih (exit 0) | Valid |
| 2 | Build produksi | `npx next build` | Build sukses, 12 halaman | Sukses, 12 halaman | Valid |
| 3 | Kesiapan basis data & Storage | `node scripts/check-setup.mjs` | Semua kolom, RPC, bucket, policy siap | `SEMUA SIAP` | Valid |
| 4 | Skema, trigger, RLS | `node scripts/db-check.mjs` | Semua assertion lulus | `PASS` | Valid |
| 5 | Kerentanan dependensi | `npm audit --omit=dev` | 0 kerentanan | 0 vulnerabilities | Valid |
| 6 | Proteksi rute | Buka `/home`, `/project/*`, `/profile` tanpa sesi | Redirect ke `/signin` | HTTP 307 → `/signin?mode=login` | Valid |
| 7 | Kinerja pemuatan board | Amati `loadBoard()` (6 query paralel + 3 lanjutan) | Board tampil < 2 detik (data 31 proyek) | ±0,4–0,8 detik pada koneksi uji | Valid |
| 8 | Konsol browser | Uji UI Edge headless | Tidak ada error runtime | 0 error konsol | Valid |

---

## 2. Daftar Screenshot untuk Bab 5 (Gambar 5.x)

Simpan berkas di `docs/gambar-bab5/` dengan nama `5-01-login.png`, dst. Ambil pada
resolusi seragam (mis. 1440×900 atau 1600×1000), zoom browser 100%, tema seperti default
aplikasi. Gunakan data demo yang sudah ada (Kopibara, Grotesk, dll.).

| No Gambar | Nama Berkas | Halaman / URL | Aktor | Isi yang Ditangkap | Keterangan untuk Teks Laporan |
|---|---|---|---|---|---|
| 5.1 | `5-01-landing.png` | `/` | — | Halaman landing: logo INVISUAL, judul, tombol Get Started, tombol Sign Up | Tampilan awal aplikasi (implementasi wireframe 4.12) |
| 5.2 | `5-02-signin.png` | `/signin` | — | Halaman login dua kolom: form email/sandi, Remember me, Forgot password | Implementasi wireframe 4.13 |
| 5.3 | `5-03-signin-error.png` | `/signin` | — | Pesan galat saat login salah (atau pesan kata sandi minimal) | Validasi autentikasi Skenario 2 |
| 5.4 | `5-04-home-pm.png` | `/home` | Project Manager | Sapaan, 5 kartu Scope of Work dengan progres, My Member | Dashboard monitoring (wireframe 4.14) |
| 5.5 | `5-05-scope-modal.png` | `/home` | PM | Modal "Scope Of Work / Client" berisi kartu proyek (Kopibara, Ranum, Tamagogo, Vale) | Daftar proyek per scope + tombol New Card khusus PM |
| 5.6 | `5-06-main-table.png` | `/project/client/kopibara` | PM | Tab Main Table: Item, Person, Status, Date, Files, Notes | Implementasi wireframe 4.15 |
| 5.7 | `5-07-task-detail.png` | board | PM | Panel Detail Tugas terbuka: status, tanggal, person, deskripsi, subtasks, komentar, lampiran | Implementasi wireframe 4.21 + Skenario 3, 4, 6, 14 |
| 5.8 | `5-08-kanban.png` | board | PM | Tab Kanban dengan 4 kolom To Do / In Progress / Review / Done | Implementasi wireframe 4.18 + F3 (drag & drop) |
| 5.9 | `5-09-calendar.png` | board | PM | Tab Calendar (mode Month atau Agenda) dengan tugas pada tanggal tenggat | Implementasi wireframe 4.16 + Skenario 9 |
| 5.10 | `5-10-doc.png` | board | PM | Tab Doc: editor blok dengan teks dan gambar, indikator tersimpan | Implementasi wireframe 4.17 + Skenario 13 |
| 5.11 | `5-11-gantt-chart.png` | board | PM | Tab Gantt & Chart: timeline batang dan grafik distribusi status | Implementasi wireframe 4.19–4.20 + Skenario 12 |
| 5.12 | `5-12-new-task.png` | board | PM | Modal New Item: nama, grup, status, prioritas, tanggal, person | Skenario 3 |
| 5.13 | `5-13-new-group.png` | board | PM | Modal tambah grup dengan pemilih warna | Skenario 11 |
| 5.14 | `5-14-members.png` | `/project/client/kopibara/members` | PM | Halaman Anggota Proyek: daftar anggota, kolom peran, tombol undang | F4/F6 + UC-02 |
| 5.15 | `5-15-notifications.png` | `/home` | PM/Member | Panel Notifikasi (tab mention/komentar/undangan) dan badge undangan | F12 + alur undangan |
| 5.16 | `5-16-profile.png` | `/profile` | PM | Halaman Profil: nama, foto, ganti kata sandi | Implementasi F14 + Skenario 15 |
| 5.17 | `5-17-workspace.png` | `/home` | PM | Pemilih workspace terbuka dengan daftar workspace dan tombol buat baru | Implementasi F15 + Skenario 16 |
| 5.18 | `5-18-home-member.png` | `/home` | Member | Home POV Member: Tugas Saya + scope yang diikuti, tanpa tombol New Scope/New Card | Bukti pembatasan UI berdasarkan peran |
| 5.19 | `5-19-member-ditolak.png` | terminal / browser | Member | Hasil uji API Member ditolak (mis. output assertion `db-check` atau respons error RLS `42501`) | Bukti Skenario 10 + Tabel 5.2 |
| 5.20 | `5-20-check-setup.png` | terminal | — | Output `node scripts/check-setup.mjs` sampai `SEMUA SIAP` | Bukti Tabel 5.3 no. 3 |
| 5.21 | `5-21-db-check.png` | terminal | — | Output `node scripts/db-check.mjs` → `PASS` | Bukti Tabel 5.3 no. 4 |
| 5.22 | `5-22-build.png` | terminal | — | Output `tsc --noEmit` (tanpa error) dan `next build` sukses | Bukti Tabel 5.3 no. 1–2 |
| 5.23 | `5-23-supabase-tables.png` | Supabase Dashboard | — | Table Editor menampilkan 12 tabel (projects, tasks, subtasks, …) | Bukti basis data (opsional) |
| 5.24 | `5-24-supabase-storage.png` | Supabase Dashboard | — | Daftar bucket: `avatars`, `task-attachments`, `project-docs` | Bukti Storage (opsional) |
| 5.25 | `5-25-supabase-policies.png` | Supabase Dashboard | — | Halaman RLS/policies salah satu tabel (mis. `tasks`) | Bukti keamanan di database (opsional) |

### Cara mengambil screenshot

1. Jalankan aplikasi lokal (`npm run dev`) atau pakai production
   `https://invisual-five.vercel.app`.
2. Login sebagai `pm.demo@invisual.test` / `Manager2026!` untuk gambar PM, dan
   `member.demo@invisual.test` / `Member2026!` untuk gambar Member.
3. Gunakan jendela 1440×900 (atau 1600×1000) dan zoom 100%. Matikan panel notifikasi
   sistem/notifikasi browser agar tidak mengganggu.
4. Simpan sebagai PNG di `docs/gambar-bab5/` dengan nama sesuai tabel.
5. Untuk gambar terminal, tangkap setelah baris terakhir muncul (pastikan status
   `SEMUA SIAP` / `PASS` / tanpa error terlihat).

---

## 3. Kerangka narasi Bab 5 (bahan tulis)

- **5.1 Implementasi** — jelaskan hasil tiap modul sesuai urutan F1–F15, sebut berkas
  utama (`app/`, `lib/db.ts`, `lib/permissions.ts`, `proxy.ts`, migrasi
  `supabase/migrations/`), dan tunjukkan gambar 5.1–5.18.
- **5.2 Pengujian** — jelaskan metode Black Box, acuan Tabel 3.5, lalu tampilkan
  Tabel 5.1 (16 skenario), Tabel 5.2 (hak akses), Tabel 5.3 (teknis). Sebutkan alat uji:
  uji manual browser, Edge headless (CDP), `scripts/db-check.mjs`, dan
  `scripts/check-setup.mjs`.
- **5.3 Evaluasi** — simpulkan temuan: 16/16 skenario valid, 10/10 uji hak akses valid,
  8/8 uji teknis valid; catat perbaikan yang muncul selama pengujian (bug tanggal mundur,
  policy hapus komentar/subtask, open redirect, pendaftar baru boleh membuat proyek).
- **5.4 Keterbatasan** — uji otomatis/unit belum ada, paginasi daftar besar belum,
  notifikasi belum real-time, uji beban belum dilakukan, SMTP belum dikonfigurasi untuk
  produksi publik.

## 4. Bahan Bab 6 (saran singkat)

- Tambahkan uji otomatis (unit test) untuk `lib/permissions.ts` dan `lib/db.ts`.
- Tambahkan paginasi/virtualisasi untuk daftar tugas dan anggota bila data membesar.
- Notifikasi real-time (Supabase Realtime) untuk komentar dan undangan.
- Konfigurasi Custom SMTP + Google OAuth bila aplikasi dibuka untuk publik.
- Audit aksesibilitas menyeluruh (navigasi keyboard, kontras).
