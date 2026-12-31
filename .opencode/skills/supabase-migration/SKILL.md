---
name: Supabase Migration
description: Membuat atau memperbaiki migrasi SQL Supabase untuk skema, RLS policy, trigger, fungsi RPC, dan bucket Storage di project INVISUAL secara idempoten dan aman.
---

# Supabase Migration

## Kemampuan

Menulis/meninjau berkas `supabase/migrations/*.sql` untuk project INVISUAL: kolom tabel, policy
RLS, fungsi helper `security definer`, trigger penjaga peran/assignee, RPC, constraint, dan
bucket/policy Supabase Storage. Memastikan migrasi aman dijalankan ulang dan kompatibel dengan
kondisi database yang mungkin belum dimigrasi.

## Kapan digunakan

- Menambah/mengubah kolom, tabel, relasi, index, atau constraint.
- Menambah/memperketat/memperbaiki policy RLS, trigger, fungsi helper, atau RPC.
- Menambah/mengubah bucket atau policy `storage.objects`.
- Memperbaiki migrasi yang gagal atau policy yang tidak berfungsi (mis. policy `ALL` terhapus).

## Instruksi pelaksanaan

1. Baca migrasi terkait di `supabase/migrations/` dan fungsi pemanggilnya di `lib/db.ts`.
   Pahami aturan peran yang berlaku (lihat skill `access-control`).
2. Beri nama berkas timestamp baru setelah yang terakhir (`20261204000000_*.sql`), format
   `YYYYMMDDHHMMSS_nama_singkat.sql`.
3. Tulis SQL **idempoten**:
   - Kolom: `alter table public.<tabel> add column if not exists ...`.
   - Policy: `drop policy if exists "<nama>" on <tabel>;` lalu `create policy "<nama>" ...`.
     Jika tabel mungkin punya policy lama bertipe `ALL`, hapus **semua** policy tabel itu lalu
     buat ulang lengkap (baca, tulis, ubah, hapus) — jangan hanya menghapus satu perintah.
   - Fungsi: `create or replace function public.<nama>(...) ...`, `security definer`,
     `set search_path = public`, `stable` bila read-only.
   - Trigger: `drop trigger if exists <nama> on <tabel>;` lalu `create trigger ...`.
   - Bucket: `insert into storage.buckets (...) values (...) on conflict (id) do nothing;`.
   - Akhiri dengan `notify pgrst, 'reload schema';` bila skema berubah.
4. Gunakan helper yang sudah ada: `invisual_is_project_manager(uuid)`,
   `invisual_is_project_member(uuid)`, `invisual_is_any_project_manager()`,
   `invisual_can_manage_projects()`, `invisual_can_read_workspace(uuid)`. Jangan membuat policy
   `using (true)` untuk `anon`/semua user.
5. Jika mengubah fungsi helper yang sudah ada, pertahankan nama parameter yang sama atau
   deteksi dulu seperti pola di `20261123000000_project_invitations.sql` (PostgreSQL menolak
   `create or replace` bila nama parameter berubah).
6. Untuk perubahan `attachments`, ingat skema lama bisa berada di luar `public`; lihat pola
   pencarian schema di `20261127000000_attachment_links.sql`.
7. Pastikan aplikasi tetap berjalan sebelum migrasi dijalankan: tambahkan/perbarui deteksi
   kompatibilitas di `lib/db.ts` (`hasProjectArchiveSupport`, `hasAttachmentUrlSupport`,
   `getSubtaskColumns`, `hasInvitationSupport`) dan pesan `MISSING_*_MESSAGE` bila relevan.
8. Perbarui `scripts/check-setup.mjs` bila ada kolom/RPC/bucket baru yang perlu dicek, lalu
   perbarui `SPEC.md` (catatan migrasi manual) dan `docs/audit-*.md` bila relevan.
9. Jangan menjalankan SQL langsung ke database tanpa persetujuan; aplikasi tidak punya runner
   migrasi otomatis. Laporkan berkas migrasi yang harus dijalankan manual di Supabase → SQL
   Editor dan perintah verifikasinya.

## Best practices

- Satu berkas migrasi fokus pada satu topik (mis. `project_archive`, `attachment_links`).
- Beri komentar header yang menjelaskan tujuan, aturan peran, apakah aman diulang, dan cara
  menjalankan.
- Policy sebutkan `to authenticated`; `select` untuk anggota, tulis sesuai peran.
- Trigger penjaga (`guard`) dipakai untuk aturan yang tidak bisa diperiksa policy saja (mis.
  melarang perubahan `assignee_id` atau `role` oleh non-PM).
- Uji dengan `node scripts/check-setup.mjs` dan `node scripts/db-check.mjs` bila kredensial
  tersedia; uji POV PM dan Member.

## Batasan — jangan dilakukan

- Jangan memakai `service_role` atau membuka akses `anon`.
- Jangan melonggarkan policy yang sudah ada tanpa analisis keamanan dan persetujuan pengguna.
- Jangan mengedit migrasi lama yang sudah dijalankan tanpa memberi tahu dan menjelaskan bahwa
  berkas harus dijalankan ulang; lebih baik buat migrasi baru yang idempoten.
- Jangan menulis migrasi yang hanya menghapus policy tanpa membuat ulang policy lengkap.
- Jangan berasumsi migrasi sudah dijalankan di database; sebutkan status manualnya.
- Jangan mengubah kode aplikasi untuk mengakali RLS (mis. menyembunyikan tombol saja).

## Contoh

```sql
-- 20261210000000_contoh_kolom.sql
-- Aman dijalankan berulang kali. Jalankan di Supabase -> SQL Editor.
alter table public.projects
  add column if not exists contoh_flag boolean not null default false;

-- Jika menyentuh policy yang mungkin bertipe ALL, buang semua policy tabel dulu.
do $$
declare pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'contoh_tabel'
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, 'contoh_tabel');
  end loop;
end $$;

create policy "invisual_contoh_read"
  on public.contoh_tabel for select
  to authenticated
  using (public.invisual_is_project_member(project_id));

notify pgrst, 'reload schema';
```
