-- ===========================================================================
-- POLICY LENGKAP UNTUK `comments` & `subtasks` (F-12, F-13)
--
-- ⚠️  JALANKAN ULANG BERKAS INI bila versi sebelumnya sudah pernah dijalankan.
--     Versi pertama berkas ini hanya menghapus policy DELETE, tetapi policy
--     bawaan tabel bertipe `ALL` — ikut terhapus bersama SELECT/INSERT/UPDATE.
--     Akibatnya komentar & subtask tidak lagi bisa dibaca maupun ditambahkan
--     (PostgREST membalas 42501). Berkas ini membuat ulang SEMUA policy,
--     sehingga aman dijalankan berkali-kali dan sekaligus memperbaiki kondisi
--     yang sudah terlanjur rusak.
--
-- Aturan yang berlaku setelah migrasi ini:
--
--   comments
--     * SELECT : seluruh anggota project boleh membaca.
--     * INSERT : anggota project, dan `author_id` harus dirinya sendiri.
--     * UPDATE : anggota project (dipakai untuk tombol Like).
--     * DELETE : penulis komentar itu sendiri, atau Project Manager/pemilik
--                project (moderasi).
--
--   subtasks
--     * SELECT / INSERT / UPDATE : anggota project (mengerjakan subtask,
--       menambah sub-subtask).
--     * DELETE : hanya Project Manager/pemilik project. Ini sejalan dengan
--       `tasks` (DELETE hanya PM) dan `can.deleteTasks` di antarmuka.
--
-- AMAN DIJALANKAN BERULANG KALI. Jalankan di Supabase -> SQL Editor.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Fungsi bantu (dibuat ulang agar berkas ini bisa dijalankan mandiri).
--    SECURITY DEFINER supaya tidak rekursif terhadap RLS.
-- ---------------------------------------------------------------------------
create or replace function public.invisual_is_project_manager(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project and p.owner_id = auth.uid()
  )
  or exists (
    select 1 from public.project_members pm
    where pm.project_id = p_project
      and pm.user_id = auth.uid()
      and pm.role = 'project_manager'
  );
$$;

create or replace function public.invisual_is_project_member(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project and p.owner_id = auth.uid()
  )
  or exists (
    select 1 from public.project_members pm
    where pm.project_id = p_project
      and pm.user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Buang SELURUH policy lama pada kedua tabel (semua perintah), lalu buat
--    ulang lengkap di bagian 3 dan 4.
-- ---------------------------------------------------------------------------
do $$
declare
  pol record;
begin
  for pol in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('comments', 'subtasks')
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. comments
-- ---------------------------------------------------------------------------
create policy "invisual_comments_read"
  on public.comments for select
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = comments.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  );

create policy "invisual_comments_insert_member"
  on public.comments for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.tasks t
      where t.id = comments.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  );

create policy "invisual_comments_update_member"
  on public.comments for update
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = comments.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
      where t.id = comments.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  );

create policy "invisual_comments_delete_author_or_manager"
  on public.comments for delete
  to authenticated
  using (
    author_id = auth.uid()
    or exists (
      select 1 from public.tasks t
      where t.id = comments.task_id
        and public.invisual_is_project_manager(t.project_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 4. subtasks
-- ---------------------------------------------------------------------------
create policy "invisual_subtasks_read"
  on public.subtasks for select
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = subtasks.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  );

create policy "invisual_subtasks_insert_member"
  on public.subtasks for insert
  to authenticated
  with check (
    exists (
      select 1 from public.tasks t
      where t.id = subtasks.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  );

create policy "invisual_subtasks_update_member"
  on public.subtasks for update
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = subtasks.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  )
  with check (
    exists (
      select 1 from public.tasks t
      where t.id = subtasks.task_id
        and public.invisual_is_project_member(t.project_id)
    )
  );

create policy "invisual_subtasks_delete_manager"
  on public.subtasks for delete
  to authenticated
  using (
    exists (
      select 1 from public.tasks t
      where t.id = subtasks.task_id
        and public.invisual_is_project_manager(t.project_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Segarkan cache skema PostgREST.
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';
