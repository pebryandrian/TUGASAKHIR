-- ============================================================================
-- Nama project pada kartu undangan
--
-- Masalah: `project_members_self_read` mengizinkan calon anggota membaca baris
-- keanggotaannya sendiri (status 'invited'), tetapi policy SELECT pada
-- `projects` hanya mengizinkan anggota yang sudah AKTIF. Akibatnya embed
-- `projects(name, scope)` pada `listMyInvitations()` mengembalikan null dan
-- kartu undangan berbunyi "mengundang Anda ke project Project".
--
-- Perbaikan: satu fungsi SECURITY DEFINER yang hanya mengembalikan nama dan
-- scope project untuk undangan milik pemanggil. Tidak membuka policy SELECT
-- pada `projects`, sehingga calon anggota tetap tidak dapat membaca isi
-- project (deskripsi, task, dsb.) sebelum menerima undangan.
-- ============================================================================

create or replace function public.invisual_invitation_projects()
returns table (project_id uuid, project_name text, project_scope text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, p.scope
  from public.project_members pm
  join public.projects p on p.id = pm.project_id
  where pm.user_id = auth.uid()
    and pm.status = 'invited';
$$;

revoke all on function public.invisual_invitation_projects() from public;
revoke all on function public.invisual_invitation_projects() from anon;
grant execute on function public.invisual_invitation_projects() to authenticated;
