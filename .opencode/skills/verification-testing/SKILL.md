---
name: Verification Testing
description: Memverifikasi perubahan project INVISUAL tanpa test runner bawaan — tsc, next build, check-setup, db-check, uji peran PM/Member, uji UI headless, dan pelaporan bukti yang jujur.
---

# Verification Testing

## Kemampuan

Menjalankan verifikasi yang sesuai dengan repo ini (tidak ada Jest/Vitest/Playwright/ESLint
terkonfigurasi) serta melaporkan hasil apa adanya: typecheck, build, kesiapan database, uji
RLS langsung, dan uji UI untuk Project Manager dan Member.

## Kapan digunakan

- Setelah setiap perubahan kode sebelum commit.
- Setelah perubahan migrasi/policy/storage atau sebelum mengklaim fitur selesai.
- Saat mendebug regresi (error build, error runtime, RLS ditolak, data tidak tersimpan).

## Instruksi pelaksanaan

1. **Jangan mengarang perintah.** Script di `package.json` hanya `dev`, `build`, `start`.
   Jangan menambah framework test/linter tanpa persetujuan.
2. **Verifikasi dasar (wajib untuk perubahan kode):**
   ```powershell
   npx tsc --noEmit
   npm run build
   ```
   Catatan: `next.config.mjs` menyetel `typescript.ignoreBuildErrors: true`, jadi build tidak
   cukup; `tsc --noEmit` harus bersih. Repo mendeklarasikan `packageManager: pnpm@12.3.4` dan
   memiliki dua lockfile (`pnpm-lock.yaml`, `package-lock.json`); jangan meregenerasi lockfile.
3. **Verifikasi database/Storage** (butuh `.env.local` berisi `NEXT_PUBLIC_SUPABASE_URL` dan
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`):
   - `node scripts/check-setup.mjs` — memeriksa kolom, RPC, bucket Storage, dan policy
     komentar/subtask secara fungsional; keluar dengan kode 1 bila belum siap. Default akun PM
     demo: `pm.demo@invisual.test` / `Manager2026!` (bisa diganti via env `CHECK_EMAIL` /
     `CHECK_PASSWORD`). Jangan cetak kredensial/token ke output publik.
   - `node scripts/db-check.mjs` — membuat akun/project/tugas uji sementara, menguji trigger
     `projects_seed`, RLS, embed notifikasi, subtask bersarang, dan autosave Doc lalu membersihkan
     project/workspace uji. Bila email confirmation aktif, skrip SKIP (bukan kegagalan kode).
4. **Verifikasi fitur & peran (manual/headless):**
   - Uji POV **Project Manager** dan **Member** minimal untuk alur yang diubah.
   - Pastikan gating tombol konsisten dengan izin (`lib/permissions.ts`) dan aksi terlarang
     ditolak saat dipanggil langsung ke Supabase dengan token Member (kode error `42501` untuk
     RLS/policy).
   - Alur sah Member harus tetap jalan: ubah status/centang tugasnya, komentar, subtask, like,
     favorit, terima/tolak undangan, keluar project, ubah profil sendiri.
   - Untuk UI, riwayat repo memakai browser headless Edge (CDP). Jika membuat skrip uji
     sementara, simpan di folder temp atau `scripts/_tmp-*.mjs` dan **jangan commit**. Periksa
     status halaman 200, error console/network, elemen terlihat/di dalam layar, interaksi,
     dan breakpoint desktop (1100–1920 px) + mobile.
5. **Cek khusus yang sering menjadi bug di repo ini:**
   - Tanggal tidak bergeser sehari (jangan `toISOString()` untuk tanggal kalender; WIB UTC+7).
   - Popover/modal tidak terpotong/tertimpa (portal + fixed + z-index).
   - Perubahan status Done menyamakan `checked` dan progres Home (`checked` atau status Done).
   - Auto-save Doc tidak berjalan sebelum `docLoaded`.
   - Pesan error migrasi/bucket tampil jelas, bukan gagal senyap.
   - Tidak ada `catch(() => [])` baru yang menelan error.
6. **Bersihkan:** hapus data/berkas uji yang dibuat; hapus skrip temp; jangan tinggalkan
   project/workspace/tugas/komentar uji di Supabase.
7. **Laporkan bukti:** sebut perintah yang benar-benar dijalankan dan hasilnya; jangan mengklaim
   lulus untuk hal yang tidak dijalankan. Catat ringkasan verifikasi di riwayat `SPEC.md`
   dan/atau body PR.

## Best practices

- Verifikasi sebelum commit, lalu ulangi `tsc`/build setelah perubahan terakhir.
- Uji dua peran, bukan hanya akun PM.
- Untuk perubahan RLS, uji langsung lewat Supabase client (bukan hanya UI) karena UI bisa
  menyembunyikan tombol tanpa menutup celah.
- Bila verifikasi gagal karena migrasi belum dijalankan, laporkan sebagai pekerjaan manual
  (berkas migrasi mana), bukan langsung mengubah kode agar "lulus".

## Batasan — jangan dilakukan

- Jangan menambah dependency/test framework/konfigurasi linter tanpa persetujuan.
- Jangan commit skrip uji sementara, hasil build `.next/`, `*.tsbuildinfo`, atau data uji.
- Jangan menjalankan skrip yang menghapus data pengguna nyata; `db-check` hanya menghapus data
  yang ia buat sendiri.
- Jangan mencetak secret/token/kredensial ke output atau file.
- Jangan mengklaim "sudah diuji" tanpa menjalankan perintah yang disebut.

## Contoh checklist

```text
[ ] npx tsc --noEmit  -> bersih
[ ] npm run build     -> sukses
[ ] node scripts/check-setup.mjs -> SEMUA SIAP (atau catat migrasi tertunda)
[ ] node scripts/db-check.mjs     -> PASS
[ ] UI PM: ...
[ ] UI Member: ...
[ ] RLS langsung (Member ditolak untuk ...): ...
[ ] Console/network bersih, data uji dibersihkan
```
