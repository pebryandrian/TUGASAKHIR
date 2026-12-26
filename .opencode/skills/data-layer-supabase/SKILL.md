---
name: Data Layer Supabase
description: Menambah atau mengubah fungsi query/CRUD di lapisan data lib/db.ts (Supabase browser client), termasuk tipe baris, pesan error, dan fallback kompatibilitas migrasi.
---

# Data Layer Supabase

## Kemampuan

Mengimplementasikan operasi baca/tulis domain melalui `lib/db.ts` (dan helper terkait seperti
`lib/permissions.ts`, `lib/template.ts`) dengan tipe TypeScript yang sesuai, error yang jelas,
pengujian izin di sisi klien, serta fallback kompatibilitas bila kolom/fitur migrasi belum ada.

## Kapan digunakan

- Menambah fungsi baru seperti `listX`, `createX`, `updateX`, `deleteX`, `setX`,
  `hasXSupport`, `canX`, atau `getX`.
- Mengubah query Supabase untuk fitur yang ada (filter, embed relasi, urutan, batas).
- Memperbaiki kegagalan simpan/RLS yang tidak terlihat, atau typo relasi embed.
- Menambah tipe baris/interface baru yang dipakai UI.

## Instruksi pelaksanaan

1. Baca `lib/db.ts`, fungsi terkait, dan migrasi yang mendefinisikan kolom/tabelnya.
2. Ikuti pola client lazy di `lib/db.ts`:
   `const supabase = () => createClient()`; jangan membuat client baru di level modul.
   Jangan mengimpor `lib/db.ts` dari `lib/template.ts` (hindari impor melingkar).
3. Definisikan/memperbarui interface baris yang diekspor (mis. `Profile`, `Project`, `Task`,
   `SubTask`) dan pakai tipe tersebut di fungsi/pemanggil.
4. Nama fungsi konsisten: `listX`, `createX`, `updateX`, `deleteX`, `setX`, `getX`,
   `hasXSupport`. Jangan menduplikasi query yang sama di beberapa fungsi.
5. Tangani error: `if (error) throw error` atau lempar `Error` berbahasa Indonesia yang jelas.
   Jangan menambah `catch(() => [])` yang menelan kegagalan; untuk update yang bisa terkena RLS,
   gunakan `.select('id')` lalu lempar pesan (lihat `NOT_ALLOWED_TASK_UPDATE_MESSAGE` di
   `updateTask`).
6. Gunakan `.single()` bila baris wajib ada dan `.maybeSingle()` bila boleh tidak ada.
   Untuk embed relasi ambigu di `project_members` → `profiles`, pakai nama constraint eksplisit
   `profiles!project_members_user_id_fkey(...)` seperti di `loadBoard`.
7. Periksa izin di sisi aplikasi sebelum mutasi yang dibatasi:
   - `assertCanManageProjects()` untuk workspace/project.
   - `assertProjectManager(projectId)` untuk update/delete project.
   - Pemeriksaan peran/aksi lain di fungsi terkait (assignee, peran, hapus tugas).
   Pemeriksaan ini **melengkapi** RLS, bukan pengganti RLS.
8. Bila bergantung pada kolom/fitur migrasi, tambahkan/pertahankan deteksi dan fallback:
   - `hasProjectArchiveSupport()` → fallback `localStorage` `invisual.archived-projects`.
   - `hasAttachmentUrlSupport()` → fallback `storage_path = 'link:<url>'`.
   - `getSubtaskColumns()` → tolak simpan meta subtask dengan `MISSING_SUBTASK_COLUMNS_MESSAGE`.
   - `hasInvitationSupport()` → fallback tambah anggota langsung.
   - `hasManagerRole()` / `canCreateProject()` untuk aturan project manager.
9. Tanggal kalender disimpan/dibandingkan sebagai `YYYY-MM-DD` lokal; jangan memakai
   `toISOString()` untuk tanggal (lihat `localISODate` di halaman board / `isoOffset` di
   `lib/template.ts`). Untuk waktu (timestamp) `toISOString()` boleh untuk waktu absolut.
10. Untuk data demo/template gunakan `lib/template.ts` dan `lib/project-template.json`, jangan
    menyisipkan data contoh langsung di komponen.

## Best practices

- Kembalikan bentuk data yang stabil (array kosong untuk daftar, `null` untuk baris opsional)
  dan tipe eksplisit agar UI tidak menebak.
- Filter data yang relevan di query (`.eq`, `.in`, `.order`, `.limit`) dan batasi kolom sensitif.
- Pertahankan komentar `//` yang menjelaskan alasan workaround (mis. embed ambigu, RLS, fallback).
- Bila menambah panggilan berblok besar, pertimbangkan `Promise.all` seperti `loadBoard`.
- Perubahan data layer yang memengaruhi perilaku fitur wajib dicatat di `SPEC.md`.

## Batasan — jangan dilakukan

- Jangan memakai `service_role` atau kunci rahasia; hanya browser client dengan anon key.
- Jangan menaruh query Supabase baru langsung di halaman/komponen; gunakan `lib/db.ts`.
  Pengecualian yang sudah ada: Server Component route untuk redirect/query awal
  (`app/project/[scope]/page.tsx`, `members/page.tsx`).
- Jangan membuat asumsi kolom sudah ada tanpa deteksi/fallback.
- Jangan menghapus fallback kompatibilitas atau pesan migrasi yang sudah ada.
- Jangan mengganti library/state management atau menambah dependensi tanpa persetujuan.
- Jangan mengubah signature fungsi yang dipakai banyak tempat tanpa memperbarui semua pemanggil.

## Contoh

```ts
// Fungsi daftar dengan error yang terlihat dan tipe eksplisit.
export async function listProjectDocs(projectId: string): Promise<DocSummary[]> {
  const db = supabase()
  const { data, error } = await db
    .from('docs')
    .select('id, project_id, updated_at')
    .eq('project_id', projectId)
    .order('updated_at', { ascending: false })
  if (error) throw error
  return (data as DocSummary[]) ?? []
}

// Update yang gagal karena RLS tidak boleh diam.
export async function updateTask(id: string, patch: Partial<Task>): Promise<void> {
  const { data, error } = await supabase().from('tasks').update(patch).eq('id', id).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new Error(NOT_ALLOWED_TASK_UPDATE_MESSAGE)
}
```

Verifikasi: `npx tsc --noEmit`, lalu `node scripts/db-check.mjs` / `node scripts/check-setup.mjs`
bila perubahan menyentuh skema, dan uji UI POV PM + Member.
