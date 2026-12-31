-- ===========================================================================
-- PENDAFTAR BARU TIDAK LAGI OTOMATIS BOLEH MEMBUAT WORKSPACE/PROJECT (Opsi C)
--
-- Masalah: `invisual_can_manage_projects()` sebelumnya mengizinkan akun yang
-- belum tergabung di project mana pun (pendaftar baru) untuk membuat
-- workspace & project. Karena pendaftaran terbuka, siapa pun yang mendaftar
-- langsung bisa menjadi "Project Manager" atas project miliknya sendiri dan
-- mengunggah berkas ke Storage.
--
-- Perbaikan: hanya Project Manager yang boleh membuat/mengubah workspace dan
-- project:
--   * pemilik project (projects.owner_id = auth.uid()), atau
--   * anggota project dengan role 'project_manager'.
--
-- Pendaftar baru (default profiles.role = 'member') tetap bisa mendaftar,
-- login, dan melihat Home (kosong), lalu menunggu diundang Project Manager.
--
-- AMAN DIJALANKAN BERULANG KALI. Jalankan di Supabase -> SQL Editor.
-- ===========================================================================

create or replace function public.invisual_can_manage_projects()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.invisual_is_any_project_manager();
$$;

notify pgrst, 'reload schema';
