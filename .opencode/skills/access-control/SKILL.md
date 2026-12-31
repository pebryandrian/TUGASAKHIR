---
name: Access Control
description: Menjaga konsistensi hak akses Project Manager vs Member di seluruh lapisan — UI (lib/permissions.ts), data layer (lib/db.ts), dan database (RLS/trigger Supabase).
---

# Access Control

## Kemampuan

Menganalisis, mengimplementasikan, dan memverifikasi aturan izin project INVISUAL untuk dua peran:
**Project Manager** dan **Member**, termasuk kepemilikan project, undangan, workspace, tugas,
subtask, komentar, lampiran, dan Doc.

## Kapan digunakan

- Menambah tombol/aksi baru yang hanya boleh dilakukan peran tertentu.
- Mengubah aturan siapa yang boleh membuat/mengubah/menghapus data.
- Memperbaiki kebocoran izin (tombol tersembunyi tapi API masih mengizinkan, atau sebaliknya).
- Mengubah peran/anggota/undangan/workspace.

## Sumber kebenaran peran

- **Peran per project:** `project_members.role` (`'project_manager'` | `'member'`).
  Satu orang bisa PM di project A dan Member di project B.
- **Pemilik project** (`projects.owner_id`) selalu Project Manager (dijaga trigger
  `projects_owner_member` dan dicek di `fetchProjectRole`).
- **`profiles.role`** hanya peran global/default, bukan dasar otorisasi project.
- **UI:** `lib/permissions.ts` — `fetchProjectRole`, `permissionsFor`, `useProjectPermissions`,
  `roleLabel`. Flag `ProjectPermissions`: `manageGroups`, `manageLabels`, `manageColumns`,
  `inviteMembers`, `manageRoles`, `deleteTasks`, `createTasks`, `assignTasks`, `editProject`,
  `deleteProject` (semua `true` hanya untuk PM).
- **Workspace/project creation:** `canCreateProject()` di `lib/db.ts` → `true` bila pengguna
  pemilik/PM minimal satu project **atau** belum tergabung di project mana pun (pendaftar baru).
  Member yang sudah tergabung tidak boleh membuat workspace/scope/card.
- **Database:** RLS + trigger adalah penjaga sebenarnya. Helper:
  `invisual_is_project_manager`, `invisual_is_project_member`, `invisual_is_any_project_manager`,
  `invisual_can_manage_projects`, `invisual_can_read_workspace`.

## Matriks izin yang berlaku

| Aksi | Project Manager / pemilik | Member |
|---|---|---|
| Membaca project, board, tugas, grup, status, komentar, Doc | Ya (project-nya) | Ya (project-nya) |
| Membuat/mengubah/menghapus project, scope, workspace | Ya | Tidak (`canCreateProject` false bila sudah tergabung) |
| Membuat/menghapus grup, status, tugas | Ya | Tidak |
| Mengubah penanggung jawab tugas/subtask | Ya | Tidak (trigger guard) |
| Mengubah status/centang/deskripsi tugas yang ditugaskan kepadanya | Ya | Ya (hanya tugasnya) |
| Membuat/mengubah subtask, komentar, like, lampiran | Ya | Ya; hapus komentar hanya milik sendiri, hapus subtask hanya PM |
| Undang anggota, ubah peran, keluarkan anggota | Ya | Tidak; boleh menerima/menolak undangan sendiri dan keluar project |
| Mengubah peran sendiri | Tidak (dilarang) | Tidak (dilarang) |
| Mengubah nama/foto profil sendiri | Ya | Ya |
| Mengubah peran orang lain (via `profiles.role`/project) | Ya (dibatasi trigger) | Tidak |
| Menandai favorit project | Ya | Ya |
| Mengubah isi tab Doc | Ya (kolaboratif) | Ya (kolaboratif, tidak dibatasi laporan) |
| Arsip proyek | Ya | Tidak |

## Instruksi pelaksanaan

1. Tentukan lapisan yang terdampak: UI gating, guard di `lib/db.ts`, dan/atau RLS/trigger SQL.
   Fitur baru yang mutasi data **wajib** punya penjagaan database, bukan hanya UI.
2. Untuk UI: ambil izin dengan `useProjectPermissions(projectId)` (halaman board) atau
   `fetchProjectRole`/`permissionsFor`; sembunyikan **dan** tolak di handler (contoh
   `openNewItemModal`, handler hapus/assignee). Jangan hanya `disabled` visual.
3. Untuk data layer: tambahkan guard yang sesuai (`assertCanManageProjects`,
   `assertProjectManager`, cek peran/assignee) dan pesan error Indonesia yang jelas.
4. Untuk database: buat/perbarui policy RLS atau trigger di migrasi baru (lihat skill
   `supabase-migration`). Trigger cocok untuk aturan yang membandingkan nilai lama/baru
   (mis. `tasks_guard_assignee`, `profiles_guard_role_update`, `project_members_guard_role`).
5. Jangan biarkan pengguna mengubah perannya sendiri; cek `old` vs `new` di trigger.
6. Untuk undangan: gunakan alur `project_members.status = 'invited'/'active'` bila migrasi
   `20261123000000_project_invitations.sql` sudah ada; jika belum, fallback `hasInvitationSupport()`
   tetap harus jalan. Jangan melonggarkan policy `projects` hanya agar nama project terlihat;
   gunakan RPC `invisual_invitation_projects()`.
7. Uji dengan dua akun: PM (mis. `pm.demo@invisual.test`) dan Member (mis. akun demo member),
   baik lewat UI maupun panggilan Supabase langsung dengan token Member. Aksi terlarang harus
   ditolak; alur sah (ubah status tugas sendiri, centang, favorit, terima undangan) tetap jalan.

## Best practices

- Tulis aturan peran di satu tempat per lapisan lalu jaga ketiganya sinkron; sebutkan di komentar.
- Gunakan `auth.uid()` di RLS; jangan percaya `user.id` dari body request.
- Sembunyikan tombol berdasarkan izin spesifik (`can.createTasks`, `can.assignTasks`,
  `can.manageLabels`, `can.deleteTasks`, `can.inviteMembers`, `can.manageRoles`) bukan cek peran
  kasar berulang.
- Perubahan izin dicatat di `docs/audit-keamanan.md` dan `SPEC.md`.

## Batasan — jangan dilakukan

- Jangan mengandalkan penyembunyian UI sebagai keamanan.
- Jangan memakai `profiles.role` untuk menentukan akses per project.
- Jangan melonggarkan policy (`using (true)`, mengizinkan `anon`, memberi Member akses tulis
  struktur) tanpa analisis dan persetujuan.
- Jangan memberi Member kemampuan membuat tugas, mengganti assignee, menghapus tugas/subtask,
  atau mengelola project/workspace/peran.
- Jangan mengizinkan siapa pun (termasuk PM) mengubah perannya sendiri.
- Jangan menambah jalur admin/service role di aplikasi.

## Contoh

```tsx
// UI: sembunyikan + tolak di handler
const can = useProjectPermissions(projectId)
{can.createTasks && (
  <button onClick={() => { if (!can.createTasks) return; openNewItemModal() }}>
    New item
  </button>
)}
```

```ts
// Data layer: guard sebelum mutasi (pelengkap RLS)
export async function deleteProject(id: string): Promise<void> {
  await assertProjectManager(id)
  const { error } = await supabase().from('projects').delete().eq('id', id)
  if (error) throw error
}
```

```sql
-- Database: RLS hanya PM yang boleh insert tugas
create policy "invisual_tasks_insert_manager"
  on public.tasks for insert to authenticated
  with check (public.invisual_is_project_manager(project_id));
```
