---
name: Git & PR Workflow
description: Menjalankan alur Git wajib project INVISUAL — satu perubahan satu commit, push tiap commit satu per satu, lalu membuat/memperbarui PR development ke main lewat scripts/open-pr.mjs tanpa membocorkan token.
---

# Git & PR Workflow

## Kemampuan

Menyelesaikan pekerjaan sesuai aturan Git di `AGENTS.md`: memeriksa perubahan, membuat commit
yang fokus, mendorongnya ke `development`, dan membuat/memperbarui pull request ke `main` secara
otomatis dengan `scripts/open-pr.mjs`.

## Kapan digunakan

- Setelah perubahan selesai diverifikasi dan siap di-commit.
- Setiap kali ada commit baru yang di-push ke `development`.
- Saat perlu mengecek/memperbarui PR yang sudah terbuka.

## Aturan wajib (dari `AGENTS.md`)

1. **Satu perubahan logis = satu commit.** Jangan menggabungkan perbaikan yang tidak berkaitan.
2. **Push setiap commit satu per satu.** Urutan per commit: `git add` → `git commit` → `git push`
   untuk commit itu, baru lanjut ke perubahan berikutnya. Jangan menumpuk beberapa commit lalu
   push sekaligus.
3. Setelah push, **buat PR otomatis** `development` → `main`:
   ```powershell
   node scripts/open-pr.mjs
   ```
   Jangan hanya menyerahkan tautan compare ke pengguna.
4. Bila PR sudah terbuka dan isinya perlu disegarkan setelah menambah commit:
   ```powershell
   node scripts/open-pr.mjs --update
   ```
5. **Selalu laporkan nomor dan tautan PR** di jawaban akhir.
6. **Jangan pernah mencetak token GitHub** ke output, berkas, atau commit. Skrip mengambil token
   dari Git Credential Manager secara internal.
7. Jangan commit skrip uji sementara (`scripts/_tmp-*.mjs`) maupun hasil build (`.next/`,
   `*.tsbuildinfo`).
8. Jangan mengubah berkas laporan (`*.docx`, `*.pdf`) di folder induk/repo.

## Instruksi pelaksanaan

1. Cek status dan diff sebelum commit:
   ```powershell
   git status --short
   git diff --stat
   ```
   Pastikan hanya berkas yang dimaksud yang berubah; tidak ada `.env.local`, secret, file build,
   atau skrip temp.
2. Jalankan verifikasi yang relevan (lihat skill `verification-testing`) sebelum commit.
3. Tentukan tipe commit sesuai pengelompokan `scripts/open-pr.mjs`:
   - `feat(...)`: fitur baru
   - `fix(...)`: perbaikan bug
   - `docs(...)`: dokumentasi (termasuk `SPEC.md`, `.opencode`, README)
   - `chore(...)`: lain-lain (setup, konfigurasi, tooling)
   Contoh riwayat repo: `fix(board): ...`, `docs(spec): ...`, `chore(setup): ...`.
4. Untuk satu perubahan:
   ```powershell
   git add <path-yang-berubah>
   git commit -m "docs(agent): tambah konfigurasi agent project"
   git push
   node scripts/open-pr.mjs
   ```
5. Jika ada perubahan logis berikutnya, ulangi dari langkah 4 dengan commit terpisah; setelah
   push, jalankan `node scripts/open-pr.mjs` (atau `--update` bila PR sudah ada dan perlu
   disegarkan).
6. Bila skrip melaporkan PR sudah terbuka tanpa `--update`, itu normal (tidak membuat PR ganda).
   Jalankan `--update` bila ingin judul/body PR memuat daftar commit terbaru.
7. Laporkan nomor PR + URL dan commit yang dibuat di jawaban akhir.

## Best practices

- Commit kecil dan fokus memudahkan review serta rollback.
- Pesan commit berbahasa Indonesia, jelas menyebut area (`board`, `home`, `db`, `migration`,
  `agent`, `skills`, `spec`, `setup`) dan alasan singkat.
- Sebelum compaction, pastikan working tree bersih (semua perubahan sudah di-commit + push + PR).
- Saat memadatkan konteks, pertahankan tujuan, keputusan teknis, daftar berkas, status commit/PR,
  migrasi Supabase yang belum dijalankan, dan langkah berikutnya.

## Batasan — jangan dilakukan

- Jangan `git add .` tanpa memeriksa status (risiko menambahkan `.env.local`, file temp, atau
  berkas tak terkait).
- Jangan mencetak atau menyalin token GitHub ke chat/file/commit.
- Jangan force-push atau menulis ulang riwayat yang sudah di-push tanpa persetujuan.
- Jangan menumpuk beberapa commit lalu push sekaligus.
- Jangan membuat PR manual di web sebagai pengganti `node scripts/open-pr.mjs`.
- Jangan commit berkas laporan `.docx`/`.pdf`, `.next/`, `*.tsbuildinfo`, atau
  `scripts/_tmp-*.mjs`.
- Jangan membuat commit kosong atau menggabungkan perubahan tidak terkait hanya agar "cepat".

## Contoh alur dua commit

```powershell
# Perubahan 1: konfigurasi agent
git add .opencode/README.md .opencode/agents
git status --short
git commit -m "docs(agent): tambah konfigurasi agent project INVISUAL"
git push
node scripts/open-pr.mjs

# Perubahan 2: skills modular
git add .opencode/skills
git status --short
git commit -m "docs(skills): tambah skills modular untuk pengembangan project"
git push
node scripts/open-pr.mjs --update
```
