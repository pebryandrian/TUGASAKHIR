# Audit Keamanan & Kesiapan — INVISUAL

Diperbarui: 31 Desember 2026

Ringkasan: seluruh migrasi database sudah dijalankan dan diverifikasi ulang pada
31 Desember 2026 (`node scripts/check-setup.mjs` → **SEMUA SIAP**,
`node scripts/db-check.mjs` → **PASS**). Tidak ada celah hak akses yang masih terbuka.
Sisa pekerjaan bersifat non-keamanan (lihat §3–§4).

---

## 1. Yang sudah aman ✅

| Aspek | Hasil | Bukti |
|---|---|---|
| Akses tanpa login | Seluruh tabel menolak permintaan `anon` (kode `42501`) | `profiles`, `projects`, `tasks`, `workspaces`, `subtasks`, `comments`, `docs`, `statuses`, `project_members` |
| Kunci rahasia di repo | Tidak ada `service_role`, secret key, atau JWT di kode yang di-commit | `git grep` pada `*.ts`, `*.tsx`, `*.mjs` |
| `.env.local` | Tidak pernah masuk riwayat git; hanya `.env.example` yang di-commit | `git log -- .env.local` kosong |
| XSS | Tidak ada `dangerouslySetInnerHTML` | `git grep` |
| Open redirect `/auth/confirm` | `next` divalidasi: hanya path relatif dengan origin yang sama | `app/auth/confirm/route.ts` (diperbaiki 31 Des 2026) |
| Kerentanan dependensi | 0 (sebelumnya 1 moderate transitive `sharp` → `semver`) | `npm audit --omit=dev` (31 Des 2026) |
| Build & tipe | `tsc --noEmit` bersih, `next build` sukses; `ignoreBuildErrors` sudah dihapus sehingga error tipe menggagalkan build | dijalankan 31 Des 2026 |
| Ubah/hapus project oleh Member | Ditolak database (0 baris terpengaruh) | uji dengan akun `dinda@invisual.test` |
| Buat project & workspace oleh Member | Ditolak database | idem |
| Hapus tugas oleh Member | Ditolak database | idem |
| Hapus komentar/subtask milik orang lain oleh Member | Ditolak policy RLS | `20261204000000_restrict_member_deletes.sql` |
| Ubah peran diri sendiri | Dikunci | `profiles.role` hanya berubah lewat PM |
| Hapus komentar/subtask milik orang lain oleh Member | Ditolak policy RLS | `20261204000000_restrict_member_deletes.sql` |
| Pendaftar baru membuat workspace/project | Ditolak RLS; Home kosong "Belum ada project yang dibagikan…" | `20261231000000_restrict_new_account_manage_projects.sql` (uji 31 Des 2026) |

---

## 2. Riwayat pengetatan RLS — semua migrasi sudah dijalankan ✅

### 2.1 Celah hak akses Member — SUDAH DITUTUP ✅

Migrasi `20261201000000_security_hardening.sql` **sudah dijalankan** pada
1 Desember 2026. Hasil verifikasi ulang:

| Tindakan Member | Sebelum | Sesudah |
|---|---|---|
| Membuat tugas | DIIZINKAN | **DITOLAK** ✅ |
| Membuat grup tugas | DIIZINKAN | **DITOLAK** ✅ |
| Membuat status | DIIZINKAN | **DITOLAK** ✅ |
| Mengganti penanggung jawab | DIIZINKAN | **DITOLAK** ✅ |
| Menaikkan peran sendiri | DIIZINKAN | **DITOLAK** ✅ |
| Mengubah peran orang lain | DIIZINKAN | **DITOLAK** ✅ |
| Menghapus tugas | DITOLAK | **DITOLAK** ✅ |
| Mengubah project | DITOLAK | **DITOLAK** ✅ |

Alur sah yang dipastikan tetap berjalan: Member mengubah status dan mencentang
tugasnya sendiri, mengubah nama profilnya, dan menandai favorit. PM tetap dapat
membuat grup/tugas/status dan mengubah peran anggota.

### 2.2 Perbaikan yang menyusul pengetatan — SUDAH DIJALANKAN ✅

Pengetatan RLS sempat memunculkan efek samping: Member tidak dapat membaca tabel
`workspaces` sama sekali (0 baris), sehingga sidebar menampilkan "Belum ada
workspace". Perbaikannya ada di `20261202000000_workspace_read_for_members.sql`
dan **sudah dijalankan**; nama workspace yang diikuti kini tampil di sidebar dan
pemilih workspace.

### 2.3 Status migrasi (verifikasi 31 Desember 2026)

Seluruh berkas di `supabase/migrations/` sudah dijalankan di project Supabase aktif:

| Migrasi | Status |
|---|---|
| `20261113000000_subtask_meta` | ADA ✅ |
| `20261114000000_rls_roles` | ADA ✅ |
| `20261114000001_attachments_storage` | ADA ✅ |
| `20261114000002_storage_avatars_docs` | ADA ✅ |
| `20261114000003_workspace_members_role` | ADA ✅ |
| `20261123000000_project_invitations` | ADA ✅ |
| `20261124000000_assignee_manager_only` | ADA ✅ |
| `20261125000000_team_member_roles` | ADA ✅ |
| `20261126000000_workspace_scope_manager_only` | ADA ✅ |
| `20261127000000_attachment_links` | ADA ✅ |
| `20261128000000_project_archive` | ADA ✅ |
| `20261201000000_security_hardening` | ADA ✅ |
| `20261202000000_workspace_read_for_members` | ADA ✅ |
| `20261203000000_invitation_project_name` | ADA ✅ |
| `20261204000000_restrict_member_deletes` | ADA ✅ |
| `20261231000000_restrict_new_account_manage_projects` | ADA ✅ (pendaftar baru tidak lagi boleh membuat workspace/project; fokus: hanya PM/pemilik project) |

Bukti: `check-setup.mjs` → **SEMUA SIAP** (11 kolom, RPC undangan, 3 bucket Storage
diuji unggah + hapus, 6 policy komentar/subtask), `db-check.mjs` → **PASS**, dan uji UI
Edge headless PM + Member 16/16 lulus tanpa error konsol pada 31 Desember 2026.

---

## 3. Perlu perhatian (bukan celah keamanan)

| Hal | Kondisi | Saran |
|---|---|---|
| Akun uji coba di `profiles` | Puluhan akun sisa pengujian (*Check User*, *Probe*, *RLS pm*, *F2 Check*, …); `db-check.mjs` juga membuat akun baru tiap dijalankan | Hapus manual lewat Supabase → Authentication bila ingin bersih |
| Verifikasi email | tergantung pengaturan Supabase | aktifkan "Confirm email" sebelum produksi |
| Rate limit login | bawaan Supabase | pertimbangkan CAPTCHA bila dibuka publik |
| Backup database | tidak ada otomatis di paket gratis | ekspor berkala dari Supabase |
| `middleware` / proteksi route | dicek per halaman | sudah diverifikasi: `/home`, `/project/*`, `/profile`, `/dashboard` → 307 tanpa sesi |
| Uji beban | belum dilakukan | data demo 31 project; uji dengan data lebih besar bila perlu |
| Aksesibilitas | label form login (`aria-label`) sudah ditambahkan 31 Des 2026; audit menyeluruh belum | audit keyboard/contrast bila diperlukan |
| BAB 5 & 6 laporan | belum ada di laporan | audit ulang setelah bagian itu ditulis |

---

## 4. Yang masih kurang untuk kelengkapan aplikasi

Fungsional (laporan TA):

- [ ] **BAB 5 Implementasi & Evaluasi** dan **BAB 6** belum ada di laporan; belum bisa diaudit.
- [ ] **Pengujian black box** (16 skenario) sudah dipetakan di `docs/audit-konsistensi-laporan.md`;
      uji UI 31 Des 2026 (16/16) mencakup alur utama PM & Member, tetapi seluruh 16 skenario
      tetap perlu dijalankan ulang penuh sebelum sidang.

Teknis:

- [x] **README** setup, verifikasi, dan deploy (31 Des 2026).
- [x] **CI** `.github/workflows/ci.yml`: `npm ci`, `tsc --noEmit`, `next build` (31 Des 2026).
- [x] **Pemeriksaan tipe saat build** aktif (`ignoreBuildErrors` dihapus, 31 Des 2026).
- [x] **Open redirect** `/auth/confirm` ditutup (31 Des 2026).
- [x] **Satu package manager**: npm (`package-lock.json`); lockfile/konfigurasi pnpm dihapus (31 Des 2026).
- [ ] **Uji otomatis** belum ada. Minimal perlu uji untuk `lib/permissions.ts` dan `lib/db.ts`.
- [ ] **Penanganan galat terpusat** belum ada; sebagian pemanggilan memakai `catch(() => [])`
      sehingga kegagalan database tampil sebagai daftar kosong, bukan pesan.
- [ ] **Pagination** belum ada pada daftar tugas dan My Member; dengan 31 project masih aman,
      tetapi akan melambat bila data bertambah banyak.
- [ ] **Indikator offline / gagal simpan** belum konsisten; beberapa perubahan optimistis bisa
      hilang tanpa pemberitahuan bila jaringan putus.
- [ ] **Duplikasi logika peran** antara `lib/permissions.ts`, `lib/db.ts`, dan migrasi SQL.
      Perlu dijaga agar ketiganya tetap sama.

---

## 5. Ringkasan tindakan

1. ✅ **Selesai:** seluruh migrasi di `supabase/migrations/` sudah dijalankan dan diverifikasi
   31 Desember 2026 (`check-setup` → SEMUA SIAP, `db-check` → PASS, uji UI 16/16).
2. ✅ **Selesai 31 Des 2026:** README, CI typecheck + build, `ignoreBuildErrors` dihapus,
   validasi `next` di `/auth/confirm`, `aria-label` form login, aset v0 tak terpakai dihapus,
   npm menjadi satu-satunya package manager.
3. Opsional/manual: bersihkan akun uji, aktifkan verifikasi email, siapkan backup, dan jalankan
   seluruh 16 skenario Black Box penuh sebelum sidang.
4. Setelah BAB 5–6 laporan tersedia, audit ulang bagian tersebut.

Status keamanan saat ini: **aman untuk dipakai bersama orang lain**. Member tidak dapat lagi
mengubah struktur project, tugas orang lain, atau peran anggota lain, baik lewat antarmuka
maupun lewat API langsung.
