# `.opencode` — Konfigurasi AI Agent & Skills INVISUAL

## Tujuan folder

Folder ini berisi konfigurasi **AI agent dan skills** untuk pengembangan project INVISUAL di
OpenCode. Isinya **bukan kode aplikasi** dan tidak memengaruhi build/runtime Next.js. Tujuannya
agar agent memahami arsitektur, konvensi, keamanan, dan alur kerja project yang sebenarnya tanpa
membuat asumsi.

## Struktur

```text
.opencode/
├── README.md                         # dokumen ini
├── agents/
│   ├── README.md                     # panduan folder agents
│   └── invisual-maintainer.md       # agent utama project
└── skills/
    ├── README.md                     # katalog & routing skill
    └── <skill-id>/
        └── SKILL.md                  # dokumentasi utama + instruksi skill
```

## Fungsi setiap bagian

| Path | Fungsi |
|---|---|
| `.opencode/agents/invisual-maintainer.md` | System prompt agent utama: project overview, arsitektur, coding standards, UI/UX, database conventions, security, workflow, testing/debugging, documentation standards, routing skill, definition of done. |
| `.opencode/agents/README.md` | Dokumentasi folder agents, cara memakai/menambah agent, hubungan dengan komponen lain. |
| `.opencode/skills/<id>/SKILL.md` | Satu skill modular berisi deskripsi kemampuan, kapan digunakan, instruksi, best practices, batasan, dan contoh. Dokumentasi utama tiap skill ada di `SKILL.md` (memenuhi format skill OpenCode). |
| `.opencode/skills/README.md` | Katalog seluruh skill, kapan memakainya, dan cara memuatnya. |

## Cara menggunakan

- **OpenCode** menemukan agent di `.opencode/agents/*.md` dan skill di
  `.opencode/skills/<id>/SKILL.md` secara otomatis (tanpa perlu konfigurasi tambahan). Pilih agent
  **Invisual Maintainer** saat sesi pengembangan, atau minta agent memuat skill dengan menyebut
  `@<skill-id>`.
- Daftar skill dan routing tugas → lihat [skills/README.md](skills/README.md).
- Aturan wajib Git/Next.js tetap dari `AGENTS.md` di root; `CLAUDE.md` hanya menunjuk ke
  `AGENTS.md`.

## Hubungan antar komponen

| Komponen | Hubungan |
|---|---|
| `AGENTS.md` | Aturan wajib project (baca dokumentasi Next.js 16, satu perubahan satu commit, push per commit, PR otomatis via `scripts/open-pr.mjs`, aturan compaction). Agent dan semua skill wajib mematuhinya. |
| `CLAUDE.md` | Berisi `@AGENTS.md`; dipertahankan apa adanya. |
| `SPEC.md` | Acuan tunggal kode ↔ skripsi. Dokumentasi agent merujuk ke sini dan tidak menduplikasi isinya. |
| `docs/audit-keamanan.md`, `docs/audit-konsistensi-laporan.md` | Dokumen audit yang diperbarui saat ada perubahan keamanan/konsistensi. |
| `scripts/open-pr.mjs`, `scripts/check-setup.mjs`, `scripts/db-check.mjs` | Perintah nyata yang dirujuk skill Git dan verifikasi. |
| `supabase/migrations/`, `lib/db.ts`, `lib/permissions.ts` | Sumber kebenaran skema, data layer, dan hak akses yang dijelaskan agent/skill. |

## Prinsip pemeliharaan

- Jangan menaruh kode aplikasi, `.env`, atau secret di folder ini.
- Jangan membuat skill duplikat; cek tabel routing di `skills/README.md` sebelum menambah skill.
- Setiap perubahan perilaku aplikasi yang memengaruhi konteks agent wajib disertai pembaruan
  dokumen di folder ini agar tidak bertentangan dengan kode.
- Ikuti alur Git wajib di `AGENTS.md` saat mengubah berkas di folder ini.
