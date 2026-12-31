# INVISUAL — Work Management App

Aplikasi work management berbasis web untuk studio kreatif (studi kasus: Invisual Studio).
Dibangun dengan **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, dan **Supabase**
(PostgreSQL + Auth + Storage).

## Fitur

- Autentikasi (login server-side, registrasi, lupa/ubah kata sandi, "Remember me", proteksi rute)
- Home dengan Scope of Work, progres tugas, **My Member**, favorit, history, dan pencarian
- Pengelolaan proyek, kartu, grup tugas, status, dan anggota (undangan berbasis email + peran)
- Tampilan proyek: **Main Table, Calendar, Doc (autosave), Kanban (drag & drop), Gantt & Chart**
- Subtask bertingkat, komentar bertingkat + like + mention, notifikasi, lampiran/tautan
- Peran **Project Manager** vs **Member** yang dijaga di UI, lapisan data, dan RLS Supabase
- Workspace, profil (nama, foto, kata sandi), arsip proyek

## Prasyarat

- Node.js 20.9+ (Next.js 16) dan **npm** (satu-satunya package manager; gunakan `package-lock.json`)
- Project Supabase (PostgreSQL, Auth, Storage)

## Setup

1. Instal dependensi:

   ```powershell
   npm install
   ```

2. Salin `.env.example` menjadi `.env.local`, lalu isi dari Supabase
   **Project Settings → API**:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   ```

   Jangan pernah meng-commit `.env.local` atau memakai `service_role` key di aplikasi.

3. Jalankan migrasi SQL di `supabase/migrations/` **berurutan** lewat Supabase → SQL Editor.

4. Verifikasi kesiapan database, RPC, dan bucket Storage:

   ```powershell
   node scripts/check-setup.mjs
   node scripts/db-check.mjs
   ```

   `check-setup.mjs` harus berakhir dengan `SEMUA SIAP`. Akun default dapat diganti lewat
   `CHECK_EMAIL` / `CHECK_PASSWORD`.

5. Isi akun & data demo (opsional, untuk demonstrasi/sidang):

   ```powershell
   node scripts/seed-demo-accounts.mjs
   node scripts/seed-demo-members.mjs
   node scripts/seed-demo-comments.mjs
   ```

   Kredensial akun demo tercantum di bagian atas masing-masing skrip.

6. Jalankan aplikasi:

   ```powershell
   npm run dev        # http://localhost:3000
   ```

## Verifikasi

Tidak ada framework test/linter terkonfigurasi. Verifikasi dilakukan dengan:

```powershell
npx tsc --noEmit
npm run build
node scripts/check-setup.mjs
node scripts/db-check.mjs
```

`next build` sudah menjalankan pemeriksaan tipe (`typescript.ignoreBuildErrors` tidak dipakai).
Workflow `.github/workflows/ci.yml` hanya menjalankan `npm ci`, typecheck, dan build dengan
environment variable Supabase dummy, jadi tidak membutuhkan secret.

## Struktur singkat

| Path | Isi |
|---|---|
| `app/` | Rute Next.js App Router (landing, auth, home, board proyek, profil) |
| `app/api/auth/signin/` | Login server-side (validasi + tulis cookie sesi) |
| `app/auth/confirm/` | Penukaran kode email Supabase (konfirmasi & reset kata sandi) |
| `components/` | Komponen UI (notifikasi, anggota proyek, pemilih workspace) |
| `lib/` | Lapisan data Supabase (`db.ts`), hak akses (`permissions.ts`), auth, util |
| `proxy.ts` | Proteksi rute & refresh sesi Supabase |
| `supabase/migrations/` | Migrasi skema, RLS, RPC, dan bucket Storage |
| `scripts/` | `check-setup`, `db-check`, seeding demo, `open-pr` |
| `docs/` | Audit keamanan & konsistensi laporan |
| `SPEC.md` | Acuan tunggal kode ↔ laporan skripsi |

## Deployment (Vercel)

1. Hubungkan repo ke Vercel, framework terdeteksi otomatis sebagai Next.js (npm).
2. Tambahkan environment variable `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   untuk Production/Preview/Development.
3. Di Supabase → Authentication → URL Configuration, daftarkan domain produksi dan
   `<domain>/auth/confirm` sebagai Redirect URL.
4. Jalankan seluruh migrasi di project Supabase produksi, lalu pastikan `check-setup.mjs` →
   `SEMUA SIAP` sebelum rilis.
5. `@vercel/analytics` hanya aktif pada build produksi di Vercel; di luar Vercel skrip analytics
   memang tidak tersedia.

## Catatan operasional

- Aktifkan **Confirm email** di Supabase untuk produksi; untuk pengembangan lokal dapat dimatikan.
- Backup database Supabase secara berkala (paket gratis tidak menyediakan backup otomatis).
- Jangan menjalankan skrip `seed-demo-*.mjs` di database produksi yang berisi data nyata.
- Pendaftaran terbuka untuk siapa saja, tetapi akun baru berperan **Member** dan tidak dapat
  membuat workspace/project sampai diundang Project Manager. Akun Project Manager pertama dibuat
  lewat seeding atau dengan menjadikan pemilik project.
- Tombol **Sign in with Google** hanya muncul bila provider Google diaktifkan di Supabase
  (Authentication → Providers → Google). Bila belum aktif, login memakai email dan kata sandi.
