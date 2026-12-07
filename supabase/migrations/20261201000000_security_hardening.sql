-- ===========================================================================
-- PENGUATAN HAK AKSES (F-13, UC-02, UC-03)
--
-- Satu berkas ini menggantikan kebutuhan menjalankan empat migrasi RLS satu per
-- satu (20261114000000, 20261124000000, 20261125000000, 20261126000000) dan
-- menutup satu lubang yang belum pernah ditutup migrasi mana pun:
--
--   Member masih dapat MEMBUAT tugas, MEMBUAT grup tugas, MEMBUAT status, dan
--   MENGGANTI penanggung jawab tugas lewat API langsung, walaupun tombolnya
--   sudah disembunyikan di antarmuka. Menyembunyikan tombol saja tidak cukup:
--   siapa pun yang memegang token login dapat memanggil Supabase tanpa lewat
--   aplikasi.
--
-- Yang TETAP boleh dilakukan Member (tidak diubah):
--   * membaca project, tugas, grup, dan status
--   * mengubah tugas yang ditugaskan kepadanya (status, centang, deskripsi)
--   * mengubah profilnya sendiri (nama, foto)
--   * menerima/menolak undangan dan keluar dari project
--   * menandai project favorit
--
-- AMAN DIJALANKAN BERULANG KALI. Jalankan di Supabase -> SQL Editor.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Fungsi bantu. SECURITY DEFINER agar tidak rekursif terhadap RLS.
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

-- Apakah pengguna adalah Project Manager pada minimal satu project.
create or replace function public.invisual_is_any_project_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p where p.owner_id = auth.uid()
  )
  or exists (
    select 1 from public.project_members pm
    where pm.user_id = auth.uid() and pm.role = 'project_manager'
  );
$$;

-- Boleh membuat/mengubah workspace dan project baru (F-03/F-15).
-- Pendaftar baru (belum tergabung di project mana pun) tetap diizinkan supaya
-- tidak terkunci di Home kosong.
create or replace function public.invisual_can_manage_projects()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.invisual_is_any_project_manager()
  or not exists (
    select 1 from public.project_members pm where pm.user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Buang SELURUH policy tulis lama pada tabel yang diatur di sini.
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
      and tablename in (
        'task_groups', 'statuses', 'tasks', 'projects',
        'project_members', 'workspaces', 'profiles'
      )
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. task_groups: anggota boleh membaca, hanya PM boleh mengubah.
-- ---------------------------------------------------------------------------
drop policy if exists "invisual_task_groups_read" on public.task_groups;
create policy "invisual_task_groups_read"
  on public.task_groups for select
  using (public.invisual_is_project_member(project_id));

create policy "invisual_task_groups_insert_manager"
  on public.task_groups for insert
  with check (public.invisual_is_project_manager(project_id));

create policy "invisual_task_groups_update_manager"
  on public.task_groups for update
  using (public.invisual_is_project_manager(project_id))
  with check (public.invisual_is_project_manager(project_id));

create policy "invisual_task_groups_delete_manager"
  on public.task_groups for delete
  using (public.invisual_is_project_manager(project_id));

-- ---------------------------------------------------------------------------
-- 4. statuses: sama seperti grup tugas.
-- ---------------------------------------------------------------------------
drop policy if exists "invisual_statuses_read" on public.statuses;
create policy "invisual_statuses_read"
  on public.statuses for select
  using (public.invisual_is_project_member(project_id));

create policy "invisual_statuses_insert_manager"
  on public.statuses for insert
  with check (public.invisual_is_project_manager(project_id));

create policy "invisual_statuses_update_manager"
  on public.statuses for update
  using (public.invisual_is_project_manager(project_id))
  with check (public.invisual_is_project_manager(project_id));

create policy "invisual_statuses_delete_manager"
  on public.statuses for delete
  using (public.invisual_is_project_manager(project_id));

-- ---------------------------------------------------------------------------
-- 5. tasks
--    * MEMBUAT tugas: hanya Project Manager (UC-03) — lubang yang baru ditutup.
--    * MEMBACA: seluruh anggota project.
--    * MENGUBAH: anggota boleh mengerjakan tugas yang ditugaskan kepadanya;
--      PM boleh mengubah semua tugas di projectnya.
--    * MENGHAPUS: hanya PM.
--    Kolom penanggung jawab dikunci terpisah oleh trigger di bagian 11.
-- ---------------------------------------------------------------------------
drop policy if exists "invisual_tasks_read" on public.tasks;
create policy "invisual_tasks_read"
  on public.tasks for select
  using (public.invisual_is_project_member(project_id));

create policy "invisual_tasks_insert_manager"
  on public.tasks for insert
  with check (public.invisual_is_project_manager(project_id));

create policy "invisual_tasks_update"
  on public.tasks for update
  using (
    public.invisual_is_project_manager(project_id)
    or assignee_id = auth.uid()
  )
  with check (
    public.invisual_is_project_manager(project_id)
    or assignee_id = auth.uid()
  );

create policy "invisual_tasks_delete_manager"
  on public.tasks for delete
  using (public.invisual_is_project_manager(project_id));

-- ---------------------------------------------------------------------------
-- 6. projects: anggota boleh membaca; hanya PM/pemilik boleh membuat,
--    mengubah, atau menghapus.
-- ---------------------------------------------------------------------------
create policy "invisual_projects_insert_manager"
  on public.projects for insert
  with check (public.invisual_can_manage_projects());

create policy "invisual_projects_update_manager"
  on public.projects for update
  using (public.invisual_is_project_manager(id))
  with check (public.invisual_is_project_manager(id));

create policy "invisual_projects_delete_manager"
  on public.projects for delete
  using (public.invisual_is_project_manager(id));

-- ---------------------------------------------------------------------------
-- 7. project_members
--    * INSERT: PM menambah anggota, pemilik menandai favorit project-nya.
--    * UPDATE: PM mengatur peran; anggota boleh memperbarui barisnya sendiri
--      (menerima undangan, menandai favorit). Peran dikunci oleh trigger.
--    * DELETE: PM mengeluarkan anggota; anggota boleh keluar sendiri.
-- ---------------------------------------------------------------------------
create policy "invisual_project_members_insert_manager"
  on public.project_members for insert
  with check (public.invisual_is_project_manager(project_id));

create policy "invisual_project_members_update_manager"
  on public.project_members for update
  using (public.invisual_is_project_manager(project_id))
  with check (public.invisual_is_project_manager(project_id));

create policy "invisual_project_members_update_self"
  on public.project_members for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "invisual_project_members_delete_manager"
  on public.project_members for delete
  using (public.invisual_is_project_manager(project_id));

create policy "invisual_project_members_delete_self"
  on public.project_members for delete
  using (user_id = auth.uid());

-- Trigger: anggota tidak boleh menaikkan perannya sendiri, dan tidak boleh
-- memindahkan baris keanggotaannya ke project lain.
create or replace function public.project_members_guard_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.project_id is distinct from old.project_id
     or new.user_id is distinct from old.user_id then
    raise exception 'Keanggotaan project tidak dapat dipindahkan';
  end if;

  if new.role is distinct from old.role
     and not public.invisual_is_project_manager(old.project_id) then
    raise exception 'Hanya Project Manager yang dapat mengubah peran anggota';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_project_members_guard_role on public.project_members;
create trigger trg_project_members_guard_role
  before update on public.project_members
  for each row
  execute function public.project_members_guard_role();

-- ---------------------------------------------------------------------------
-- 8. workspaces: hanya PM (atau pendaftar baru) yang boleh mengubah.
-- ---------------------------------------------------------------------------
create policy "invisual_workspace_insert_manager"
  on public.workspaces for insert
  with check (public.invisual_can_manage_projects());

create policy "invisual_workspace_update_manager"
  on public.workspaces for update
  using (public.invisual_can_manage_projects())
  with check (public.invisual_can_manage_projects());

create policy "invisual_workspace_delete_manager"
  on public.workspaces for delete
  using (public.invisual_can_manage_projects());

-- ---------------------------------------------------------------------------
-- 9. profiles
--    * UPDATE sendiri: boleh (nama, foto).
--    * UPDATE orang lain: hanya PM, dan hanya kolom `role`.
-- ---------------------------------------------------------------------------
create policy "invisual_profiles_update_self"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "invisual_profiles_update_manager"
  on public.profiles for update
  using (public.invisual_is_any_project_manager())
  with check (public.invisual_is_any_project_manager());

create or replace function public.profiles_guard_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Peran sendiri tidak boleh diubah dari mana pun.
  if new.id = auth.uid() and new.role is distinct from old.role then
    raise exception 'Peran Anda sendiri tidak dapat diubah';
  end if;

  -- Mengubah profil orang lain: hanya kolom role yang boleh berbeda.
  if new.id <> auth.uid() then
    if new.name is distinct from old.name
       or new.email is distinct from old.email
       or new.avatar_url is distinct from old.avatar_url then
      raise exception 'Hanya peran yang dapat diubah pada profil orang lain';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_guard_role on public.profiles;
create trigger trg_profiles_guard_role
  before update on public.profiles
  for each row
  execute function public.profiles_guard_role();

-- ---------------------------------------------------------------------------
-- 10. Penanggung jawab tugas hanya boleh diubah Project Manager (F-13).
--     RLS tidak dapat membandingkan nilai lama dan baru, jadi dipakai trigger.
-- ---------------------------------------------------------------------------
create or replace function public.tasks_guard_assignee()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.assignee_id is distinct from old.assignee_id then
    if not public.invisual_is_project_manager(old.project_id) then
      raise exception 'Hanya Project Manager yang dapat mengubah penanggung jawab tugas';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tasks_guard_assignee on public.tasks;
create trigger trg_tasks_guard_assignee
  before update on public.tasks
  for each row
  execute function public.tasks_guard_assignee();

create or replace function public.subtasks_guard_assignee()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid;
begin
  if new.assignee_id is distinct from old.assignee_id then
    select t.project_id into v_project from public.tasks t where t.id = old.task_id;
    if v_project is not null and not public.invisual_is_project_manager(v_project) then
      raise exception 'Hanya Project Manager yang dapat mengubah penanggung jawab subtask';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_subtasks_guard_assignee on public.subtasks;
create trigger trg_subtasks_guard_assignee
  before update on public.subtasks
  for each row
  execute function public.subtasks_guard_assignee();

-- ---------------------------------------------------------------------------
-- 11. Segarkan cache skema PostgREST.
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';
