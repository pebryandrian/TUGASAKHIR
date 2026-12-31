# Skills — `.opencode/skills`

## Tujuan folder

Kumpulan **skills modular** untuk pengembangan project INVISUAL. Setiap skill berada di folder
sendiri `<skill-id>/SKILL.md` agar ditemukan otomatis oleh OpenCode (ID = nama folder, huruf kecil
kebab-case). `SKILL.md` adalah dokumentasi utama sekaligus instruksi skill; tidak ada README
terpisah di dalam folder skill agar tidak duplikat.

Semua skill wajib mengikuti aturan `AGENTS.md` (Next.js 16: baca `node_modules/next/dist/docs/`;
satu perubahan satu commit; push per commit; PR via `scripts/open-pr.mjs`; jangan commit
secret/temp/build/laporan).

## Cara memuat

- Di OpenCode, muat dengan tool `skill` memakai ID persis (contoh `supabase-migration`), atau
  sebut `@supabase-migration` di prompt.
- Beberapa skill dapat digabung untuk satu tugas; jangan memuat skill yang tidak relevan.
- Tabel routing yang sama juga ada di agent utama
  [`.opencode/agents/invisual-maintainer.md`](../agents/invisual-maintainer.md).

## Katalog skill

| ID | File | Kemampuan | Gunakan saat | Jangan dipakai untuk |
|---|---|---|---|---|
| `supabase-migration` | `supabase-migration/SKILL.md` | Migrasi SQL idempoten: kolom, RLS policy, helper, trigger, RPC, bucket Storage | Perubahan skema/policy/trigger/Storage di `supabase/migrations/` | Query/CRUD aplikasi di `lib/db.ts` (pakai `data-layer-supabase`) |
| `data-layer-supabase` | `data-layer-supabase/SKILL.md` | Fungsi query/CRUD & tipe di `lib/db.ts`, error jelas, fallback kompatibilitas | Menambah/mengubah fungsi data, embed relasi, penanganan error simpan | Menulis SQL migrasi (pakai `supabase-migration`) atau styling |
| `access-control` | `access-control/SKILL.md` | Aturan Project Manager vs Member di UI + data layer + RLS/trigger | Menambah aksi berizin, memperbaiki kebocoran izin, peran/undangan/workspace | Perubahan UI murni atau migrasi tanpa aturan izin |
| `nextjs-app-router` | `nextjs-app-router/SKILL.md` | Route, layout, Server/Client Component, proxy, redirect, params Promise, auth flow Next.js 16 | Menambah halaman/route, mengubah proteksi rute/login, navigasi | Logika domain board (pakai `task-board-features`) |
| `board-ui-patterns` | `board-ui-patterns/SKILL.md` | Tailwind v4, Base UI/shadcn, Lucide, portal modal/popover, layout sidebar, aksesibilitas | Membuat/memperbaiki komponen, modal, dropdown, popover, layout, responsif | Perilaku data/domain (pakai `task-board-features`/`data-layer-supabase`) |
| `task-board-features` | `task-board-features/SKILL.md` | Domain Home & board: tab, status 4 baku, progres Done, tanggal lokal, subtask, komentar, notifikasi, Doc, template, arsip, favorit | Mengubah fitur/perilaku board dan halaman Home | Perubahan khusus upload/bucket (pakai `file-storage`) |
| `file-storage` | `file-storage/SKILL.md` | Bucket `avatars`/`task-attachments`/`project-docs`, path, signed URL, hapus objek, lampiran tautan | Fitur unggah/unduh/hapus berkas, error bucket/policy Storage | Perubahan policy tabel biasa (pakai `supabase-migration`) |
| `verification-testing` | `verification-testing/SKILL.md` | `tsc`, `next build`, `check-setup`, `db-check`, uji peran PM/Member, uji UI headless, bukti jujur | Sebelum commit/selesai, setelah perubahan kode/DB, saat debug regresi | Menambah framework test (tidak ada di repo) |
| `git-pr-workflow` | `git-pr-workflow/SKILL.md` | Commit per perubahan, push per commit, PR otomatis `development → main`, laporan PR | Setiap commit/push/PR | Menentukan isi teknis perubahan |
| `spec-docs-sync` | `spec-docs-sync/SKILL.md` | Sinkronisasi `SPEC.md`, `docs/audit-*.md`, `.opencode/` tanpa menyentuh `.docx`/`.pdf` | Setelah fitur/perbaikan/skema berubah, atau menemukan selisih dokumen | Mengubah laporan skripsi `.docx`/`.pdf` |

## Contoh kombinasi

- **Fitur baru di board:** `task-board-features` + `data-layer-supabase` + `access-control`
  (+ `supabase-migration` bila perlu kolom/RLS) + `board-ui-patterns` + `verification-testing` +
  `git-pr-workflow` + `spec-docs-sync`.
- **Perbaikan izin Member:** `access-control` + `supabase-migration` + `verification-testing` +
  `git-pr-workflow`.
- **Perbaikan unggah lampiran:** `file-storage` + `data-layer-supabase` (bila perlu) +
  `verification-testing` + `git-pr-workflow`.
- **Halaman/route baru:** `nextjs-app-router` + `board-ui-patterns` + `verification-testing` +
  `git-pr-workflow` + `spec-docs-sync`.

## Struktur wajib setiap skill

Setiap `SKILL.md` memuat frontmatter `name` + `description`, lalu bagian:
1. Kemampuan.
2. Kapan digunakan.
3. Instruksi pelaksanaan.
4. Best practices.
5. Batasan — jangan dilakukan.
6. Contoh (bila relevan).

## Prinsip pemeliharaan

- Jangan membuat skill yang tumpang tindih; cek tabel di atas sebelum menambah/menggabungkan.
- Skill harus dapat dipakai mandiri (menyebut aturan kunci tanpa mengharuskan membaca skill lain).
- Setiap perubahan konvensi project (perpustakaan, perintah, izin, skema, path) wajib
  memperbarui skill/agent yang relevan agar tidak bertentangan dengan kode.
- Jangan menaruh kode aplikasi, secret, atau data sensitif di folder skill.
