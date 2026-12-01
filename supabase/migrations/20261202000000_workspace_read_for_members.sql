-- ===========================================================================
-- Member dapat MELIHAT workspace tempat ia mengerjakan project.
--
-- Masalah: policy SELECT pada `workspaces` hanya mengizinkan pemilik/pengelola.
-- Akibatnya seorang Member melihat sidebar "Belum ada workspace" padahal ia
-- sedang mengerjakan beberapa project di dalam workspace tersebut. Pemilih
-- workspace di Home juga kosong, sehingga ia tidak bisa memfilter project.
--
-- Perbaikan: izinkan membaca workspace yang berisi project tempat pengguna
-- menjadi anggota (atau menjadi pemilik). Tidak ada data baru yang terbuka:
-- nama workspace hanya terlihat oleh orang yang sudah terlibat di dalamnya.
--
-- Hanya menambah policy SELECT. Policy lain (insert/update/delete) tetap
-- dikelola oleh 20261201000000_security_hardening.sql.
--
-- AMAN DIJALANKAN BERULANG KALI. Jalankan di Supabase -> SQL Editor.
-- ===========================================================================

create or replace function public.invisual_can_read_workspace(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- Pengelola (Project Manager / pendaftar baru) tetap melihat semuanya.
  select public.invisual_can_manage_projects()
  -- Pemilik project di workspace tersebut.
  or exists (
    select 1 from public.projects p
    where p.workspace_id = p_workspace
      and p.owner_id = auth.uid()
  )
  -- Anggota pada salah satu project di workspace tersebut.
  or exists (
    select 1
    from public.projects p
    join public.project_members pm on pm.project_id = p.id
    where p.workspace_id = p_workspace
      and pm.user_id = auth.uid()
  );
$$;

drop policy if exists "invisual_workspace_read" on public.workspaces;
create policy "invisual_workspace_read"
  on public.workspaces for select
  using (public.invisual_can_read_workspace(id));

notify pgrst, 'reload schema';
