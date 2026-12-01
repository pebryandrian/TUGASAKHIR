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

### 2.2 Perbaikan yang menyusul pengetatan

Pengetatan RLS memunculkan satu efek samping: Member tidak dapat membaca tabel
`workspaces` sama sekali (0 baris), sehingga sidebar menampilkan "Belum ada
workspace". Perbaikannya ada di migrasi berikut — **belum dijalankan**:

```
supabase/migrations/20261202000000_workspace_read_for_members.sql
```

Sebelum migrasi ini jalan, antarmuka menampilkan "Semua workspace" / "Semua
project" (bukan pesan menyesatkan "Belum ada workspace"). Setelah dijalankan,
nama workspace yang diikuti akan muncul di sidebar dan pemilih workspace.

### 2.3 Migrasi lain yang belum dijalankan

Hasil pemeriksaan langsung ke database (1 Des 2026):

| Migrasi | Status | Dampak bila belum |
|---|---|---|
| `20261201000000_security_hardening` | **ADA** ✅ | — |
| `20261202000000_workspace_read_for_members` | **BELUM** | nama workspace tidak terbaca Member |
| `20261203000000_invitation_project_name` | **BELUM** | kartu undangan berbunyi "… ke project Project" |
| `20261113000000_subtask_meta` | **BELUM** | meta subtask (assignee/status/tenggat) tidak tersimpan |
| `20261123000000_project_invitations` | **BELUM** | alur undangan tidak aktif; anggota langsung ditambahkan |
| `20261114000003_workspace_members_role` | **BELUM** | kolom peran anggota workspace tidak ada |
| `20261114000001_attachments_storage` | ADA | — |
| `20261114000002_storage_avatars_docs` | ADA | — |
| `20261127000000_attachment_links` | ADA | — |
| `20261128000000_project_archive` | ADA | — |

Urutan yang disarankan: **workspace_read_for_members**, lalu **subtask_meta**,
lalu **project_invitations**, lalu **workspace_members_role**. Migrasi
`invitation_project_name` boleh dijalankan kapan saja setelah
`project_invitations`.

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

1. ✅ **Selesai:** `security_hardening` sudah dijalankan — celah hak akses Member tertutup.
2. **Sangat disarankan:** jalankan `20261202000000_workspace_read_for_members.sql`
   agar Member dapat melihat nama workspace-nya.
3. Lalu tiga migrasi lain: `subtask_meta`, `project_invitations`, `workspace_members_role`.
4. Opsional: bersihkan akun uji coba, aktifkan verifikasi email, siapkan backup.
5. Setelah BAB 5–6 laporan tersedia, audit ulang bagian tersebut.

Status keamanan saat ini: **aman untuk dipakai bersama orang lain**. Member tidak
dapat lagi mengubah struktur project, tugas orang lain, atau peran anggota lain,
baik lewat antarmuka maupun lewat API langsung.
