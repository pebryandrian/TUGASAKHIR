---
name: Task Board Features
description: Mengubah perilaku domain Home dan board proyek INVISUAL — tab Main Table/Calendar/Doc/Kanban/Gantt & Chart, status, progres, tanggal lokal, subtask, komentar, notifikasi, Doc autosave, template, arsip, dan favorit.
---

# Task Board Features

## Kemampuan

Mengimplementasikan atau memperbaiki perilaku fitur yang terlihat di Home dan halaman board
(`/project/[scope]/[card]`) tanpa merusak aturan domain yang sudah ditetapkan (status baku,
progres, tanggal lokal, autosave Doc, template, arsip, notifikasi).

## Kapan digunakan

- Mengubah tab atau isi board: Main Table, Calendar, Doc, Kanban, Gantt & Chart, panel Detail
  Tugas.
- Mengubah perilaku tugas, subtask, komentar, lampiran, notifikasi, favorit, arsip, atau data
  contoh.
- Mengubah tampilan Home yang terkait Scope of Work, Tugas Saya, My Member, History, undangan.

## Aturan domain yang harus dipertahankan

| Area | Aturan di kode |
|---|---|
| Status Kanban | 4 status baku: `To Do`, `In Progress`, `Review`, `Done` (`initialStatusList` di halaman board). Jangan ubah default ini tanpa permintaan eksplisit; label kustom hanya pelengkap. |
| Selesai | Tugas dianggap selesai bila `checked` ATAU status berlabel `Done`. `setTaskStatus` dan bulk-set-status menyamakan `checked` dengan status Done; `listProjectTaskStats()` menghitung `checked` atau status Done; `listMyTasks()` hanya mengambil `checked = false`. |
| Tab board | Tab tetap: `Main Table`, `Calendar`, `Doc`, `Kanban`, dan `Gantt & Chart` (satu tab gabungan; tidak ada tab Gantt/Chart terpisah dan tidak ada tombol `+` Add View). |
| Tanggal | Tanggal kalender (`date` Postgres) memakai komponen LOKAL: `localISODate`/`fromISODate`/`isoOffset`. Jangan memakai `toISOString()` untuk tanggal (menggeser hari di WIB). Urai string `YYYY-MM-DD` manual. |
| Main Table | Kolom tambahan default `['Priority', 'Files', 'Notes']`; pilihan disimpan per project di `localStorage` key `invisual.table-columns.<projectId>`. Notes disimpan di `tasks.description`; Files = lampiran berkas/tautan. |
| Popover sel | Status/Tanggal/Person/Subtask memakai portal `TablePopover` (z 141), hanya satu popover terbuka, ikut scroll. |
| Subtask | Bertingkat via `parent_id`; kolom meta (assignee/status/due/priority) opsional dengan deteksi `getSubtaskColumns()` + pesan `MISSING_SUBTASK_COLUMNS_MESSAGE`. |
| Komentar & like | Komentar bertingkat `parent_id`, like, mention `@Nama`; notifikasi membaca tabel `comments`. Hapus komentar: penulis sendiri atau PM. |
| Notifikasi | `listNotifications()` membuang komentar milik sendiri, urut terbaru, limit 50. Tab: All, I got a mention (cocokkan nama lengkap & nama depan, case-insensitive), Invitation (RPC `invisual_invitation_projects`), Bookmarked (preferensi lokal `invisual.notifications`). |
| Doc | Editor blok disimpan JSONB di `docs.blocks`; autosave debounce 800 ms hanya setelah `docLoaded`; undo/redo; gambar/berkas di `project-docs` (path disimpan, URL ditandatangani saat tampil). |
| Home | Scope tetap & urut `SCOPE_ORDER = ['client','font','marketplace','studio project','mockup']`; gambar per nama scope; workspace aktif menyaring `listProjects(workspaceId)`; arsip via `setProjectArchived` (fallback localStorage); favorit di `project_members.favorite`; History `invisual.recent-projects`; My Member dari data project terlihat (`listTeamProfiles`/`listTeamRoles`). |
| Template | `lib/template.ts` + `lib/project-template.json`; `pickTemplate` memilih contoh jika nama+scope cocok; `applyProjectTemplate` memakai ulang grup kosong hasil trigger; `seedDemoProjects` melewati project yang sudah ada dan menjaga izin PM. |
| Navigasi | Tombol kembali board: kembali ke `/home?scope=<scope>` bila datang dari Home (penanda `sessionStorage`), ke board sebelumnya bila dari board lain, atau `/home`. Jangan merusak `markBoardOpenedFromHome`/`takeBoardOrigin`/`rememberBoardVisit`/`cameFromAnotherBoard`. |

## Instruksi pelaksanaan

1. Baca bagian terkait di halaman board/Home, `lib/db.ts`, `lib/template.ts`, dan `lib/utils.ts`.
   Cari dengan grep (halaman board 8900 baris — edit terarah, bukan tulis ulang).
2. Tentukan apakah perubahan menyentuh data layer (`data-layer-supabase`), izin
   (`access-control`), skema (`supabase-migration`), atau hanya UI (`board-ui-patterns`).
3. Jaga state sinkron: mutasi optimistis harus tetap menangani kegagalan (tampilkan pesan
   `notifySaveError`/notice), dan perubahan status Done harus memperbarui `checked` sekaligus.
4. Untuk tanggal gunakan helper lokal yang sudah ada; jangan menambah konversi UTC baru.
5. Untuk subtask, hormati kolom opsional: jangan mengasumsikan kolom meta ada tanpa
   `subtaskColumns`/`getSubtaskColumns()`.
6. Untuk Doc, jangan menulis autosave sebelum `docLoaded`; simpan path Storage di blok dan
   buat signed URL saat render.
7. Untuk notifikasi, jangan menampilkan komentar sendiri; jangan mengubah key localStorage tanpa
   kompatibilitas.
8. Perbarui `SPEC.md` riwayat perubahan untuk setiap perubahan perilaku fitur, termasuk alasan
   dan hasil verifikasi.

## Best practices

- Pertahankan fitur tambahan yang sudah diminta pemilik (undangan, Files/Notes, dropdown peran,
  History, Muat contoh) walaupun tidak disebut laporan.
- Gunakan data contoh/template untuk demo, jangan hardcode data project di komponen.
- Setelah perubahan board, uji POV PM dan Member pada tab yang terdampak, plus refresh halaman
  untuk memastikan persistensi.

## Batasan — jangan dilakukan

- Jangan mengubah 4 status baku, menggabungkan tab lagi, atau memisahkan Gantt/Chart kembali.
- Jangan memakai `toISOString()` untuk tanggal kalender.
- Jangan mengganti key `localStorage`/`sessionStorage` yang sudah ada tanpa migrasi.
- Jangan mengubah perilaku Doc menjadi kolaboratif-only yang memblokir Member tanpa keputusan
  pemilik/laporan.
- Jangan menambah tab/aksi di luar permintaan atau menghapus fitur yang ada.
- Jangan mengandalkan tombol tersembunyi untuk keamanan; pasangkan dengan RLS.
- Jangan membuat query Supabase baru langsung di halaman; gunakan `lib/db.ts`.

## Contoh

```ts
// Sinkronisasi Done: status dan checked harus sejalan.
const isDone = newStatus.trim().toLowerCase() === 'done'
updateTaskRow(taskId, { status_id: statusId, checked: isDone })
```

```ts
// Tanggal lokal, bukan toISOString().
function localISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
```
