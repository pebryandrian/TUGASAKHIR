# Audit Keamanan & Kesiapan — INVISUAL

Diperbarui: 1 Desember 2026

Ringkasan: aplikasi **belum sepenuhnya aman** sampai satu migrasi dijalankan.
Selain itu ada beberapa hal non-keamanan yang perlu diselesaikan sebelum
dipakai untuk sidang atau produksi. Rinciannya di bawah.

---

## 1. Yang sudah aman ✅

| Aspek | Hasil | Bukti |
|---|---|---|
| Akses tanpa login | Seluruh tabel menolak permintaan `anon` (kode `42501`) | `profiles`, `projects`, `tasks`, `workspaces`, `subtasks`, `comments`, `docs`, `statuses`, `project_members` |
| Kunci rahasia di repo | Tidak ada `service_role`, secret key, atau JWT di kode yang di-commit | `git grep` pada `*.ts`, `*.tsx`, `*.mjs` |
| `.env.local` | Tidak pernah masuk riwayat git; hanya `.env.example` yang di-commit | `git log -- .env.local` kosong |
| XSS | Tidak ada `dangerouslySetInnerHTML` | `git grep` |
| Kerentanan dependensi | **0** (dari 15: 1 critical, 6 high, 8 moderate) | `npm audit` dan `npm audit --omit=dev` |
| Build & tipe | `tsc --noEmit` bersih, `next build` sukses | dijalankan 1 Des 2026 |
| Ubah/hapus project oleh Member | Ditolak database (0 baris terpengaruh) | uji dengan akun `dinda@invisual.test` |
| Buat project & workspace oleh Member | Ditolak database | idem |
| Hapus tugas oleh Member | Ditolak database | idem |
| Ubah peran diri sendiri | Dikunci | `profiles.role` hanya berubah lewat PM |

---

## 2. Belum aman ⚠️ — WAJIB dijalankan

### 2.1 Celah hak akses Member (temuan utama)

Menyembunyikan tombol di antarmuka **tidak cukup**. Dengan token login miliknya,
seorang Member masih dapat memanggil API Supabase langsung dan:

| Tindakan | Status sebelum migrasi | Seharusnya |
|---|---|---|
| Membuat tugas | **DIIZINKAN** | hanya PM |
| Membuat grup tugas | **DIIZINKAN** | hanya PM |
| Membuat status alur kerja | **DIIZINKAN** | hanya PM |
| Mengganti penanggung jawab tugas | **DIIZINKAN** | hanya PM |
| Mengubah peran anggota lain | **DIIZINKAN** | hanya PM |

Bukti uji (akun Member `dinda@invisual.test`, sebelum migrasi):

```
buat grup tugas       : 1 baris — CEK!
buat status           : 1 baris — CEK!
ganti penanggung jawab: 1 baris — CEK!
ubah peran orang      : 1 baris — CEK!
```

**Perbaikan:** jalankan satu berkas berikut di Supabase → SQL Editor:

```
supabase/migrations/20261201000000_security_hardening.sql
```

Berkas ini menggabungkan empat migrasi RLS yang belum pernah dijalankan
(`20261114000000`, `20261124000000`, `20261125000000`, `20261126000000`) dan
menutup lubang `tasks` yang belum ditangani migrasi mana pun.

Setelah dijalankan, kelima tindakan di atas ditolak, sedangkan yang berikut
tetap berjalan normal: Member membaca project, mengubah status dan centang
tugasnya sendiri, mengubah nama/foto profilnya, menerima undangan, dan keluar
dari project.

### 2.2 Migrasi lain yang belum dijalankan

Hasil pemeriksaan langsung ke database (1 Des 2026):

| Migrasi | Status | Dampak bila belum |
|---|---|---|
| `20261201000000_security_hardening` | **BELUM** | celah di 2.1 tetap terbuka |
| `20261113000000_subtask_meta` | **BELUM** | meta subtask (assignee/status/tenggat) tidak tersimpan |
| `20261123000000_project_invitations` | **BELUM** | alur undangan tidak aktif; anggota langsung ditambahkan |
| `20261114000003_workspace_members_role` | **BELUM** | kolom peran anggota workspace tidak ada |
| `20261114000001_attachments_storage` | ADA | — |
| `20261114000002_storage_avatars_docs` | ADA | — |
| `20261127000000_attachment_links` | ADA | — |
| `20261128000000_project_archive` | ADA | — |

Urutan yang disarankan: **security_hardening** dulu, lalu **subtask_meta**,
lalu **project_invitations**, lalu **workspace_members_role**.

---

## 3. Perlu perhatian (bukan celah keamanan)

| Hal | Kondisi | Saran |
|---|---|---|
| Akun uji coba di `profiles` | ±29 akun sisa pengujian (*Check User*, *Probe*, *RLS pm*, *F2 Check*, …) | sudah tidak tampil di My Member; hapus manual lewat Supabase → Authentication bila ingin bersih |
| Verifikasi email | tergantung pengaturan Supabase | aktifkan "Confirm email" sebelum produksi |
| Rate limit login | bawaan Supabase | pertimbangkan CAPTCHA bila dibuka publik |
| Backup database | tidak ada otomatis di paket gratis | ekspor berkala dari Supabase |
| `middleware` / proteksi route | dicek per halaman | sudah diverifikasi: `/home` dan `/project/*` memerlukan sesi |
| Uji beban | belum dilakukan | data demo 31 project; uji dengan data lebih besar bila perlu |
| Aksesibilitas | belum diaudit | tombol sudah memakai `aria-label`; audit penuh belum |
| BAB 5 & 6 laporan | belum ada di `revisi22.pdf` | audit ulang setelah bagian itu ditulis |

---

## 4. Yang masih kurang untuk kelengkapan aplikasi

Fungsional (laporan TA):

- [ ] **BAB 5 Implementasi & Evaluasi** dan **BAB 6** belum ada di laporan; belum bisa diaudit.
- [ ] **Pengujian black box** (16 skenario) sudah dipetakan di `docs/audit-konsistensi-laporan.md`, tetapi belum dijalankan ulang seluruhnya setelah perubahan terakhir.

Teknis:

- [ ] **Uji otomatis** belum ada. Semua verifikasi masih manual lewat Edge headless. Minimal perlu uji untuk `lib/permissions.ts` dan `lib/db.ts`.
- [ ] **Penanganan galat terpusat** belum ada; sebagian pemanggilan memakai `catch(() => [])` sehingga kegagalan database tampil sebagai daftar kosong, bukan pesan.
- [ ] **Pagination** belum ada pada daftar tugas dan My Member; dengan 31 project masih aman, tetapi akan melambat bila data bertambah banyak.
- [ ] **Indikator offline / gagal simpan** belum konsisten; beberapa perubahan optimistis bisa hilang tanpa pemberitahuan bila jaringan putus.
- [ ] **Duplikasi logika peran** antara `lib/permissions.ts`, `lib/db.ts`, dan migrasi SQL. Perlu dijaga agar ketiganya tetap sama.
- [ ] **`shadcn` sebagai devDependency** — sudah dipindah, tetapi perlu dipastikan tidak ada impor runtime di kemudian hari.

---

## 5. Ringkasan tindakan

1. **Wajib:** jalankan `supabase/migrations/20261201000000_security_hardening.sql`.
2. **Sangat disarankan:** jalankan tiga migrasi lain di tabel 2.2.
3. Opsional: bersihkan akun uji coba, aktifkan verifikasi email, siapkan backup.
4. Setelah BAB 5–6 laporan tersedia, audit ulang bagian tersebut.

Tanpa langkah 1, aplikasi **belum aman** untuk dipakai bersama orang lain,
karena seorang Member dapat mengubah struktur project lewat API.
