# Agents — `.opencode/agents`

## Tujuan folder

Menyimpan definisi agent OpenCode tingkat project. Setiap berkas Markdown di folder ini menjadi
satu agent yang dapat dipilih di OpenCode; nama berkas menjadi ID agent (`invisual-maintainer.md`
→ ID `invisual-maintainer`).

## Daftar file

| File | ID / mode | Fungsi |
|---|---|---|
| `invisual-maintainer.md` | `invisual-maintainer` / `primary` | Agent utama untuk mengembangkan aplikasi INVISUAL. Berisi konteks project lengkap: overview, arsitektur, standar koding, UI/UX, konvensi database, keamanan, alur kerja, testing/debugging, standar dokumentasi, routing skill, dan definition of done. |

## Cara menggunakan

- Di OpenCode, pilih agent **Invisual Maintainer** (`invisual-maintainer`) sebagai agent utama
  sesi, atau minta agent memakai profil tersebut.
- Agent ini otomatis memuat instruksi project (`AGENTS.md`) dan skill di `.opencode/skills/`.
  Muat skill lewat tool `skill` dengan ID yang tercantum di tabel routing pada body agent.
- Jika ingin memakai agent ini sebagai subagent, ubah `mode` di frontmatter menjadi `subagent` atau
  `all` (dokumentasi OpenCode V2: https://opencode.ai/docs/agents).

## Hubungan dengan komponen lain

- `AGENTS.md` (root): aturan wajib Next.js 16 dan alur Git/push/PR. Selalu berlaku dan menang bila
  berbeda dengan body agent.
- `CLAUDE.md`: hanya `@AGENTS.md` (kompatibilitas Claude Code).
- `.opencode/skills/`: kemampuan modular yang dirujuk agent lewat tabel routing.
- `SPEC.md`: acuan produk/skripsi; kode aktual adalah kebenaran implementasi.
- Frontmatter agent memblokir edit pada `*.docx`, `*.pdf`, dan `.env*` agar berkas laporan/rahasia
  tidak tersentuh.

## Menambah agent baru

1. Buat berkas `<id>.md` di folder ini dengan frontmatter `description`, `mode`, dan `permissions`
   bila perlu.
2. Tulis system prompt di body; jangan menduplikasi seluruh isi agent utama — rujuk skill/berkas
   yang ada.
3. Perbarui tabel di README ini.
