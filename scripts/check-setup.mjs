// Memeriksa kesiapan Supabase untuk seluruh fitur aplikasi.
//
//   node scripts/check-setup.mjs
//
// Yang diperiksa (semuanya butuh migrasi manual di Supabase -> SQL Editor):
//   1. Kolom tambahan: attachments.url, subtasks.*, projects.archived,
//      profiles.role, project_members.status/invited_by.
//   2. Fungsi RPC nama project undangan (invisual_invitation_projects).
//   3. Bucket Storage: avatars, task-attachments, project-docs (unggah + hapus
//      berkas percobaan, jadi sekaligus menguji policy).
//
// Keluar dengan kode 1 bila ada yang belum siap, supaya bisa dipakai di CI.
// Kredensial bisa diganti lewat env CHECK_EMAIL / CHECK_PASSWORD; bawaan memakai
// akun demo Project Manager.

import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

const email = process.env.CHECK_EMAIL ?? 'pm.demo@invisual.test'
const password = process.env.CHECK_PASSWORD ?? 'Manager2026!'

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
})

const problems = []
const ok = (label, detail) => console.log(`  OK    ${label}${detail ? ` — ${detail}` : ''}`)
const bad = (label, fix, detail) => {
  problems.push({ label, fix })
  console.log(`  KURANG ${label}${detail ? ` — ${detail}` : ''}`)
  console.log(`         jalankan: ${fix}`)
}

const login = await (async () => {
  // Koneksi Supabase kadang gagal sesaat ("fetch failed"); ulangi beberapa kali.
  let last
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await db.auth.signInWithPassword({ email, password })
    if (!res.error) return res
    last = res.error
    await new Promise((r) => setTimeout(r, 2000 * attempt))
  }
  return { error: last }
})()
if (login.error) {
  console.error(`Gagal login sebagai ${email}: ${login.error.message}`)
  console.error('Setel CHECK_EMAIL / CHECK_PASSWORD bila memakai akun lain.')
  process.exit(1)
}
console.log(`Login: ${email}\n`)

console.log('1) Kolom tabel')
const columns = [
  ['attachments', 'url', 'supabase/migrations/20261127000000_attachment_links.sql'],
  ['subtasks', 'assignee_id', 'supabase/migrations/20261113000000_subtask_meta.sql'],
  ['subtasks', 'status_id', 'supabase/migrations/20261113000000_subtask_meta.sql'],
  ['subtasks', 'due_date', 'supabase/migrations/20261113000000_subtask_meta.sql'],
  ['subtasks', 'priority', 'supabase/migrations/20261113000000_subtask_meta.sql'],
  ['projects', 'archived', 'supabase/migrations/20261128000000_project_archive.sql'],
  ['projects', 'archived_at', 'supabase/migrations/20261128000000_project_archive.sql'],
  ['profiles', 'role', 'supabase/migrations/20261125000000_team_member_roles.sql'],
  ['project_members', 'status', 'supabase/migrations/20261123000000_project_invitations.sql'],
  ['project_members', 'invited_by', 'supabase/migrations/20261123000000_project_invitations.sql'],
  ['project_members', 'favorite', 'supabase/migrations/20261123000000_project_invitations.sql'],
]
for (const [table, column, fix] of columns) {
  const { error } = await db.from(table).select(column).limit(1)
  if (error) bad(`${table}.${column}`, fix, error.message)
  else ok(`${table}.${column}`)
}

console.log('\n2) Fungsi RPC')
const rpc = await db.rpc('invisual_invitation_projects')
if (rpc.error) {
  bad(
    'rpc invvisual_invitation_projects (nama project pada undangan)',
    'supabase/migrations/20261203000000_invitation_project_name.sql',
    rpc.error.message,
  )
} else {
  ok('rpc invvisual_invitation_projects', `${rpc.data?.length ?? 0} undangan`)
}

console.log('\n3) Bucket Storage')
// Pakai ID dari hasil login ÔÇö panggilan `getUser()` terpisah kadang gagal
// sesaat (null) sehingga skrip crash tanpa pesan yang jelas.
let uid = login.data.user?.id ?? null
if (!uid) {
  for (let attempt = 1; attempt <= 3 && !uid; attempt++) {
    const res = await db.auth.getUser()
    uid = res.data.user?.id ?? null
    if (!uid) await new Promise((r) => setTimeout(r, 1500 * attempt))
  }
}
if (!uid) {
  console.error('Gagal membaca sesi pengguna setelah login (getUser mengembalikan null).')
  process.exit(1)
}

// Path uji harus mengikuti policy tiap bucket:
//   avatars        -> folder pertama HARUS user id (`<uid>/berkas`), sesuai
//                     `avatars_insert`; aplikasi juga memakai pola ini.
//   task-attachments / project-docs -> policy hanya memeriksa bucket_id.
const buckets = [
  ['avatars', `${uid}/setup-check-${Date.now()}.txt`, 'supabase/migrations/20261114000002_storage_avatars_docs.sql'],
  ['task-attachments', `setup-check/${uid}-${Date.now()}.txt`, 'supabase/migrations/20261114000001_attachments_storage.sql'],
  ['project-docs', `setup-check/${uid}-${Date.now()}.txt`, 'supabase/migrations/20261114000002_storage_avatars_docs.sql'],
]
for (const [bucket, path, fix] of buckets) {
  const upload = await db.storage
    .from(bucket)
    .upload(path, new Blob(['ok'], { type: 'text/plain' }), { upsert: true })
  if (upload.error) {
    // Bedakan dua penyebab agar tidak salah menuduh migrasi belum dijalankan.
    const notFound = /bucket not found/i.test(upload.error.message)
    bad(
      `bucket ${bucket}`,
      notFound ? fix : `${fix} (bucket ADA, tetapi policy menolak — periksa policy ${bucket}_* di storage.objects)`,
      upload.error.message,
    )
    continue
  }
  await db.storage.from(bucket).remove([path])
  ok(`bucket ${bucket}`, 'unggah + hapus berhasil')
}

console.log('\n4) Policy komentar & subtask')
// Policy tidak bisa dibaca lewat API (pg_policies hanya untuk service role), jadi
// diuji secara fungsional: baca, tambah, lalu hapus lagi. Ini menangkap kasus
// nyata saat policy SELECT/INSERT ikut terhapus sehingga kedua tabel mati.
const FIX_DELETES = 'supabase/migrations/20261204000000_restrict_member_deletes.sql'
const { data: anyTask } = await db.from('tasks').select('id').limit(1).maybeSingle()

if (!anyTask) {
  console.log('  LEWATI tidak ada tugas untuk diuji (buat satu tugas dulu)')
} else {
  const readC = await db.from('comments').select('id').limit(1)
  if (readC.error) bad('baca comments', FIX_DELETES, readC.error.message)
  else ok('baca comments')

  const readS = await db.from('subtasks').select('id').limit(1)
  if (readS.error) bad('baca subtasks', FIX_DELETES, readS.error.message)
  else ok('baca subtasks')

  const newComment = await db
    .from('comments')
    .insert({ task_id: anyTask.id, body: 'check-setup: uji tulis', author_id: uid })
    .select('id')
    .maybeSingle()
  if (newComment.error) {
    bad('tambah komentar', FIX_DELETES, newComment.error.message)
  } else {
    ok('tambah komentar')
    // Penulis selalu boleh menghapus komentarnya sendiri.
    const del = await db.from('comments').delete().eq('id', newComment.data.id).select('id')
    if (del.error) bad('hapus komentar sendiri', FIX_DELETES, del.error.message)
    else ok('hapus komentar sendiri')
  }

  const newSub = await db
    .from('subtasks')
    .insert({ task_id: anyTask.id, text: 'check-setup: uji tulis', position: 999 })
    .select('id')
    .maybeSingle()
  if (newSub.error) {
    bad('tambah subtask', FIX_DELETES, newSub.error.message)
  } else {
    ok('tambah subtask')
    // Hanya PM yang boleh menghapus subtask; akun non-PM wajar ditolak.
    const del = await db.from('subtasks').delete().eq('id', newSub.data.id).select('id')
    if (del.error) {
      console.log(
        '        (hapus subtask ditolak — wajar bila akun ini bukan Project Manager; hapus manual bila perlu)',
      )
    } else {
      ok('hapus subtask (akun ini Project Manager)')
    }
  }
}

await db.auth.signOut()

console.log('')
if (problems.length === 0) {
  console.log('SEMUA SIAP: skema, RPC, dan Storage sudah lengkap.')
} else {
  console.log(`BELUM SIAP: ${problems.length} hal perlu dibereskan.`)
  const files = [...new Set(problems.map((p) => p.fix))]
  console.log('Jalankan berkas migrasi berikut di Supabase -> SQL Editor:')
  for (const f of files) console.log(`  - ${f}`)
  process.exitCode = 1
}
