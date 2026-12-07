-- ===========================================================================
-- MEMBATASI PENGHAPUSAN KOMENTAR & SUBTASK (F-12, F-13)
--
-- Temuan audit 2026-12-07: dengan token login miliknya, seorang Member masih
-- dapat MENGHAPUS komentar milik Project Manager dan MENGHAPUS subtask yang
-- dibuat PM, walaupun tombolnya tidak ditampilkan di antarmuka. Policy lama
-- pada `comments` dan `subtasks` hanya memeriksa keanggotaan project, bukan
-- siapa pemilik isinya.
--
-- Aturan baru:
--   * comments  — boleh dihapus oleh PENULIS komentar itu, atau oleh
--                 Project Manager/pemilik project (moderasi).
--   * subtasks  — hanya Project Manager/pemilik project. Ini sejalan dengan
--                 `tasks` (DELETE hanya PM) dan `can.deleteTasks` di UI.
--
-- Membaca, menulis komentar, memberi like, dan mengerjakan subtask (centang,
-- ubah status/tanggal/prioritas) TIDAK diubah.
--
-- AMAN DIJALANKAN BERULANG KALI. Jalankan di Supabase -> SQL Editor.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Fungsi bantu (dibuat ulang agar berkas ini bisa dijalankan mandiri).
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

-- ---------------------------------------------------------------------------
-- 2. Buang SELURUH policy DELETE lama pada kedua tabel.
--    Policy bersifat OR: satu policy lama yang longgar membuat policy baru
--    tidak berpengaruh.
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
      and cmd in ('DELETE', 'ALL')
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. comments: penulis sendiri atau Project Manager.
-- ---------------------------------------------------------------------------
create policy "invisual_comments_delete_author_or_manager"
  on public.comments for delete
  to authenticated
  using (
    author_id = auth.uid()
    or exists (
      select 1
      from public.tasks t
      where t.id = comments.task_id
        and public.invisual_is_project_manager(t.project_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 4. subtasks: hanya Project Manager/pemilik project.
-- ---------------------------------------------------------------------------
create policy "invisual_subtasks_delete_manager"
  on public.subtasks for delete
  to authenticated
  using (
    exists (
      select 1
      from public.tasks t
      where t.id = subtasks.task_id
        and public.invisual_is_project_manager(t.project_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Segarkan cache skema PostgREST.
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';
