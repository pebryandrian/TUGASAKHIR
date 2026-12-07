-- Lampiran berupa TAUTAN (mis. Google Drive) — kolom Files pada Main Table.
--
-- Sebelum migrasi ini, tabel `attachments` hanya bisa mencatat berkas yang
-- diunggah ke Supabase Storage (`storage_path`). Supaya tautan Drive juga bisa
-- disimpan, ditambahkan kolom `url`, dan `storage_path` dibuat boleh kosong.
--
-- Catatan kompatibilitas: aplikasi mendeteksi ada/tidaknya kolom `url`. Bila
-- migrasi ini belum dijalankan, tautan tetap bisa disimpan dengan menuliskannya
-- ke `storage_path` berawalan `link:` sehingga fitur tidak mati. Setelah migrasi
-- dijalankan, tautan otomatis memakai kolom `url` yang benar.
--
-- AMAN DIJALANKAN BERULANG KALI. Jalankan di Supabase -> SQL Editor.
--
-- Catatan revisi: versi sebelumnya memakai `alter table public.attachments`
-- secara langsung. Bila tabel itu ternyata tidak berada di schema `public`
-- (skema awal aplikasi dibuat manual lewat SQL Editor, bukan oleh migrasi di
-- folder ini), PostgreSQL membalas:
--     ERROR: 42P01: relation "public.attachments" does not exist
-- Sekarang tabel dicari dulu di seluruh schema, lalu semua perintah dijalankan
-- pada relasi yang benar-benar ditemukan. Bila tabelnya tidak ada sama sekali
-- (mis. query dijalankan pada project Supabase yang salah), migrasi berhenti
-- dengan pesan yang jelas, bukan error mentah.

do $$
declare
  v_rel regclass;
  v_schema text;
begin
  -- Cari tabel bernama `attachments` di schema mana pun, utamakan `public`.
  select c.oid::regclass, n.nspname
    into v_rel, v_schema
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relname = 'attachments'
    and c.relkind in ('r', 'p')            -- tabel biasa / partitioned
    and n.nspname not in ('pg_catalog', 'information_schema')
  order by (n.nspname = 'public') desc, n.nspname
  limit 1;

  if v_rel is null then
    raise exception
      'Tabel "attachments" tidak ditemukan di database ini. Periksa bahwa SQL Editor dibuka pada project Supabase yang benar (yang dipakai aplikasi), lalu jalankan lagi.';
  end if;

  raise notice 'Memperbarui tabel % (schema %)', v_rel, v_schema;

  -- 1. Kolom untuk menyimpan tautan.
  execute format('alter table %s add column if not exists url text', v_rel);

  -- 2. Lampiran berupa tautan tidak punya berkas di Storage.
  execute format('alter table %s alter column storage_path drop not null', v_rel);

  -- 3. Minimal salah satu harus terisi: berkas atau tautan.
  execute format('alter table %s drop constraint if exists attachments_target_check', v_rel);
  execute format(
    'alter table %s add constraint attachments_target_check check (storage_path is not null or url is not null)',
    v_rel
  );

  -- 4. Pindahkan tautan mode kompatibilitas (`link:https://...`) ke kolom `url`.
  execute format(
    $q$update %s
          set url = substring(storage_path from 6),
              storage_path = null
        where storage_path like 'link:%%'
          and url is null$q$,
    v_rel
  );

  -- 5. Indeks untuk pencarian lampiran per tugas.
  execute format('create index if not exists attachments_task_idx on %s (task_id)', v_rel);
end $$;

notify pgrst, 'reload schema';
