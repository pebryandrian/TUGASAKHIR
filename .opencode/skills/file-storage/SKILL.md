---
name: File Storage
description: Mengelola unggah/unduh/hapus berkas Supabase Storage INVISUAL — bucket avatars, task-attachments, project-docs, signed URL, path aman, pesan bucket belum siap, dan lampiran tautan.
---

# File Storage

## Kemampuan

Mengimplementasikan dan memverifikasi fitur penyimpanan berkas: foto profil, lampiran tugas
(berkas & tautan), serta gambar/berkas tab Doc, termasuk path Storage, policy, signed URL,
pembersihan objek, dan penanganan error bila bucket/migrasi belum ada.

## Kapan digunakan

- Menambah/mengubah unggah, tampil, unduh, atau hapus berkas.
- Mengubah bucket/policy Storage atau path penyimpanan.
- Memperbaiki error unggah (`Bucket not found`, `row-level security`, `policy`).
- Menambah jenis lampiran/tautan atau migrasi kolom `attachments.url`.

## Bucket & path yang berlaku

| Bucket | Visibilitas | Path | Aturan |
|---|---|---|---|
| `avatars` | publik | `<user_id>/<timestamp>.<ext>` | Hanya gambar, maks 2 MB, `upsert: true`, URL publik. Policy insert/update/delete memeriksa folder pertama = `auth.uid()`. |
| `task-attachments` | privat | `<task_id>/<timestamp>-<nama-aman>` | `upsert: false`, cache 3600, signed URL 1 jam; hapus objek hanya oleh pengunggah; metadata di tabel `attachments`. |
| `project-docs` | privat | `<project_id>/<timestamp>-<nama-aman>` | `upsert: false`, cache 3600, signed URL 1 jam; blok Doc menyimpan path Storage. |

Lampiran tautan (mis. Google Drive): disimpan di `attachments.url` bila kolom tersedia; jika
belum (`hasAttachmentUrlSupport()`), fallback `storage_path = 'link:<url>'` dengan helper
`isLinkPath`, `linkUrlFromPath`, `attachmentLinkOf`. URL dinormalisasi `normalizeLink` hanya
http/https.

## Instruksi pelaksanaan

1. Gunakan fungsi di `lib/db.ts` (`uploadAvatar`, `uploadAttachment`, `addAttachmentLink`,
   `getAttachmentUrl`, `deleteAttachmentWithFile`, `uploadDocFile`, `getDocFileUrl`) dan
   konstanta bucket/pesan `MISSING_BUCKET_MESSAGE`, `MISSING_AVATAR_BUCKET_MESSAGE`,
   `MISSING_DOC_BUCKET_MESSAGE`. Jangan menduplikasi logika Storage di komponen.
2. Sanitasi nama berkas: `file.name.replace(/[^\w.\- ]+/g, '_')`; tambahkan timestamp untuk
   menghindari bentrok; jangan memakai nama mentah pengguna di path.
3. Validasi sebelum unggah: avatar harus `file.type.startsWith('image/')` dan ukuran ≤ 2 MB.
4. Jika unggah berhasil tetapi insert metadata gagal, hapus objek Storage yang sudah terunggah
   (`remove([path])`) agar tidak menjadi sampah — pola ada di `uploadAttachment`.
5. Jika metadata dihapus, hapus objek Storage kecuali path bertipe tautan (`isLinkPath`).
6. Baca berkas privat dengan signed URL (`createSignedUrl(path, 3600)`), bukan membuat bucket
   menjadi publik. Tampilkan `null`/pesan bila gagal.
7. Bila bucket belum ada/policy menolak, deteksi pesan error dan lempar `MISSING_*_MESSAGE` yang
   mengarahkan ke berkas migrasi yang tepat; jangan menampilkan error mentah Supabase.
8. Bucket/policy dibuat lewat migrasi idempoten (`insert into storage.buckets ... on conflict do
   nothing`, policy `storage.objects`); lihat `20261114000001_attachments_storage.sql` dan
   `20261114000002_storage_avatars_docs.sql`. Untuk bucket baru: tambahkan migrasi, tambahkan
   pengecekan di `scripts/check-setup.mjs`, perbarui `SPEC.md`.
9. Uji Storage dengan `node scripts/check-setup.mjs` (mengunggah lalu menghapus berkas uji di
   ketiga bucket; path avatars wajib diawali `<uid>`). Hapus data uji setelah selesai.

## Best practices

- Simpan path di database, bukan base64 di kolom tabel.
- Batasi ukuran/jenis berkas di kode dan, bila perlu, policy; beri pesan Indonesia yang jelas.
- Gunakan `cacheControl: '3600'` seperti kode existing.
- Jaga fallback tautan agar fitur lampiran tetap jalan sebelum migrasi `attachments.url`.

## Batasan — jangan dilakukan

- Jangan menambah `service_role`/secret key atau membuat bucket privat menjadi publik.
- Jangan menaruh berkas avatar di luar folder `<uid>/`.
- Jangan menghapus pesan/deteksi `MISSING_*_MESSAGE` atau fallback `link:`.
- Jangan meninggalkan objek yatim saat insert metadata gagal atau metadata dihapus.
- Jangan mengubah nama/struktur bucket yang sudah dipakai tanpa migrasi data dan persetujuan.
- Jangan mengunggah berkas uji ke data produksi tanpa membersihkannya kembali.

## Contoh

```ts
const safeName = file.name.replace(/[^\w.\- ]+/g, '_')
const path = `${taskId}/${Date.now()}-${safeName}`

const { error: uploadError } = await db.storage
  .from(ATTACHMENT_BUCKET)
  .upload(path, file, { cacheControl: '3600', upsert: false })
if (uploadError) {
  if (/bucket|not found|policy|row-level/i.test(uploadError.message)) {
    throw new Error(MISSING_BUCKET_MESSAGE)
  }
  throw uploadError
}

const { data, error } = await db
  .from('attachments')
  .insert({ task_id: taskId, name: file.name, storage_path: path, owner_id: user.id })
  .select()
  .single()
if (error) {
  await db.storage.from(ATTACHMENT_BUCKET).remove([path])
  throw error
}
```
