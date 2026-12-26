---
name: Spec & Docs Sync
description: Menjaga SPEC.md, docs/audit-*.md, dan dokumentasi .opencode tetap sinkron dengan kode aktual — mencatat riwayat perubahan, migrasi manual, temuan, dan selisih dokumen tanpa menyentuh laporan .docx/.pdf.
---

# Spec & Docs Sync

## Kemampuan

Memperbarui dokumentasi project secara akurat setelah perubahan kode/fitur/skema, mencatat
riwayat di `SPEC.md`, menjaga konsistensi dengan `docs/audit-keamanan.md` dan
`docs/audit-konsistensi-laporan.md`, serta memperbarui dokumentasi agent/skill di `.opencode/`
bila konteks project berubah.

## Kapan digunakan

- Setelah menambah/mengubah fitur, perilaku UI, izin, skema database, atau migrasi.
- Saat menemukan ketidaksesuaian antara kode dan `SPEC.md`/dokumen audit.
- Saat menambah/mengubah agent, skill, atau konvensi project di `.opencode/`.
- Sebelum membuat PR/commit yang menyertakan perubahan perilaku.

## Instruksi pelaksanaan

1. Baca bagian `SPEC.md` yang relevan: fitur wajib, model data/implementasi nyata, peta fitur
   skripsi ↔ kode, status dokumen, dan riwayat perubahan (`## 7. Riwayat perubahan`).
2. Kode aktual adalah kebenaran implementasi. Jangan menulis dokumentasi berdasarkan asumsi;
   buktikan dengan membaca kode/menjalankan verifikasi.
3. Untuk perubahan fitur/perbaikan, tambahkan entri di bagian riwayat `SPEC.md` dengan format
   yang sudah ada:
   `- **YYYY-MM-DD** – ringkasan singkat; sebab, perubahan teknis, dan hasil verifikasi.`
   Jangan menghapus/menimpa riwayat lama. Gunakan tanggal hari ini.
4. Perbarui bagian `SPEC.md` lain bila terdampak: tabel fitur/status, catatan migrasi manual,
   keputusan terbuka, atau bab laporan yang relevan. Jangan mengklaim fitur "nyata" bila belum
   diuji.
5. Perbarui `docs/audit-keamanan.md` bila ada perubahan izin/RLS/temuan keamanan, dan
   `docs/audit-konsistensi-laporan.md` bila pemetaan fitur/use case/tabel/skenario Black Box
   berubah. Sertakan tanggal pembaruan; jangan menyalin ulang seluruh isi.
6. Migrasi database: jangan menulis status "sudah dijalankan" tanpa bukti. Rujuk
   `node scripts/check-setup.mjs` untuk kondisi aktual; catat berkas migrasi yang masih perlu
   dijalankan manual di Supabase SQL Editor.
7. Selisih dokumen yang **sudah diketahui** (jangan "diperbaiki" otomatis tanpa persetujuan):
   - `SPEC.md` menyebut `app/signin/actions.ts`, sedangkan kode memakai
     `app/api/auth/signin/route.ts`.
   - `docs/audit-konsistensi-laporan.md` masih menyebut `GanttView` & `ChartView` sebagai tab
     terpisah, sedangkan kode sudah menggabungkannya menjadi tab `Gantt & Chart`.
   - Dokumen audit bertanggal lebih lama dari perubahan terakhir; `SPEC.md` riwayat terbaru dan
     kode aktual lebih baru.
   Laporkan selisih seperti ini kepada pengguna; jangan mengubah klaim laporan skripsi.
8. Dokumentasi di `.opencode/`: `README.md` tiap folder menjelaskan tujuan/fungsi/hubungan, dan
   `SKILL.md` tiap skill adalah dokumentasi utama skill tersebut. Jangan membuat README duplikat
   di dalam folder skill. Perbarui `.opencode/skills/README.md` bila menambah/menghapus skill.
9. Jangan mengubah berkas laporan `*.docx` atau `*.pdf` (termasuk di `docs/` dan folder induk).

## Best practices

- Tulis ringkas, sebut path berkas/perintah nyata, dan bahasa Indonesia yang konsisten dengan
  dokumen existing.
- Pisahkan fakta (kode/perintah) dari rencana; tandai pekerjaan manual dengan jelas.
- Satu perubahan kode + dokumentasinya sebaiknya berada dalam commit yang sama atau commit
  `docs(...)` terpisah yang jelas terkait.
- Tautkan ke `SPEC.md` daripada menyalin isinya ke banyak tempat.

## Batasan — jangan dilakukan

- Jangan mengubah laporan `*.docx`/`*.pdf` atau berkas di folder induk.
- Jangan mengarang hasil verifikasi atau status migrasi.
- Jangan menghapus riwayat perubahan `SPEC.md` atau menulis ulang kesimpulan audit tanpa bukti.
- Jangan membuat dokumentasi/fitur berdasarkan asumsi; bila informasi belum jelas, tanyakan.
- Jangan membuat file dokumentasi duplikat untuk hal yang sudah dijelaskan di `SPEC.md`.
- Jangan mengubah klaim skripsi (fitur wajib, tabel, skenario) hanya agar cocok dengan kode tanpa
  persetujuan pengguna.

## Contoh entri riwayat

```md
- **2026-12-26** – **Ringkasan perubahan.** Penyebab/konteks singkat; perubahan pada
  `path/berkas.ts`; perilaku baru; catatan migrasi manual bila ada. Verifikasi: `npx tsc --noEmit`
  bersih, `npm run build` sukses, uji UI POV PM/Member lulus.
```
