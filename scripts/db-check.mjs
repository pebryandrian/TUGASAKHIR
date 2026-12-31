// Self-check for the Supabase schema, triggers, and RLS.
// Run: node scripts/db-check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
// Pembuatan workspace/project hanya untuk Project Manager (migrasi
// 20261231000000_restrict_new_account_manage_projects.sql), jadi pengujian
// memakai akun PM demo. Timpa lewat CHECK_EMAIL / CHECK_PASSWORD bila perlu.
const email = process.env.CHECK_EMAIL ?? 'pm.demo@invisual.test'
const password = process.env.CHECK_PASSWORD ?? 'Manager2026!'

let projectId
let workspaceId
let memberClient
try {
  const auth = await supabase.auth.signInWithPassword({ email, password })
  assert.ok(!auth.error, `login PM gagal: ${auth.error?.message}`)

  const ws = await supabase
    .from('workspaces')
    .insert({ name: 'Check WS', owner_id: auth.data.user.id })
    .select()
    .single()
  assert.ok(!ws.error, `workspace insert failed: ${ws.error?.message}`)
  workspaceId = ws.data.id

  // ws_write RLS: owner boleh rename workspace-nya (dipakai menu opsi workspace).
  const renamedWs = await supabase
    .from('workspaces')
    .update({ name: 'Check WS Renamed' })
    .eq('id', ws.data.id)
    .select('name')
    .single()
  assert.ok(!renamedWs.error, `workspace rename failed: ${renamedWs.error?.message}`)
  assert.equal(renamedWs.data.name, 'Check WS Renamed')

  const { data: user } = await supabase.auth.getUser()
  const project = await supabase
    .from('projects')
    .insert({ name: 'Check Project', scope: 'check', workspace_id: ws.data.id, owner_id: user.user.id })
    .select()
    .single()
  assert.ok(!project.error, `project insert failed: ${project.error?.message}`)
  projectId = project.data.id

  // `projects.workspace_id` ON DELETE SET NULL → hapus workspace TIDAK menghapus project,
  // project hanya kehilangan workspace-nya. Ini yang dijanjikan dialog konfirmasi di UI.
  const delWs = await supabase.from('workspaces').delete().eq('id', ws.data.id).select('id')
  assert.ok(!delWs.error, `workspace delete failed: ${delWs.error?.message}`)
  assert.equal(delWs.data.length, 1, 'workspace harus benar-benar terhapus')
  workspaceId = null
  const orphan = await supabase.from('projects').select('workspace_id').eq('id', projectId).single()
  assert.equal(orphan.data.workspace_id, null, 'project harus tetap ada dengan workspace_id NULL')

  // projects_seed trigger: 4 statuses, 1 group, 1 doc row.
  const statuses = await supabase.from('statuses').select('id, label, position').eq('project_id', projectId).order('position')
  assert.deepEqual(
    statuses.data.map((s) => s.label),
    ['To Do', 'In Progress', 'Review', 'Done'],
  )
  const groups = await supabase.from('task_groups').select('id').eq('project_id', projectId)
  assert.equal(groups.data.length, 1)
  const doc = await supabase.from('docs').select('blocks').eq('project_id', projectId).single()
  assert.deepEqual(doc.data.blocks, [])

  // add_project_owner trigger: owner is a project_manager member.
  const member = await supabase.from('project_members').select('role').eq('project_id', projectId).single()
  assert.equal(member.data.role, 'project_manager')

  const task = await supabase
    .from('tasks')
    .insert({
      project_id: projectId,
      group_id: groups.data[0].id,
      status_id: statuses.data[0].id,
      title: 'Check Task',
      due_date: '2026-03-28',
    })
    .select()
    .single()
  assert.ok(!task.error, `task insert failed: ${task.error?.message}`)

  // Kanban move: To Do -> Review.
  const review = statuses.data.find((s) => s.label === 'Review')
  await supabase.from('tasks').update({ status_id: review.id }).eq('id', task.data.id)
  const moved = await supabase.from('tasks').select('status_id').eq('id', task.data.id).single()
  assert.equal(moved.data.status_id, review.id)

  const sub = await supabase.from('subtasks').insert({ task_id: task.data.id, text: 'sub', position: 0 }).select().single()
  assert.ok(!sub.error, `subtask insert failed: ${sub.error?.message}`)

  // Nested subtask (sub-subtask) via parent_id.
  const subChild = await supabase
    .from('subtasks')
    .insert({ task_id: task.data.id, text: 'child', position: 1, parent_id: sub.data.id })
    .select()
    .single()
  assert.ok(!subChild.error, `nested subtask insert failed: ${subChild.error?.message}`)
  assert.equal(subChild.data.parent_id, sub.data.id)

  const comment = await supabase.from('comments').insert({ task_id: task.data.id, body: 'hi', author_id: user.user.id }).select().single()
  assert.ok(!comment.error, `comment insert failed: ${comment.error?.message}`)

  // Embed notifikasi (dipakai panel Notification di /home): komentar + author + task + grup + project.
  const notif = await supabase
    .from('comments')
    .select(
      'id, task_id, body, likes, created_at, profiles(name, avatar_url), tasks(title, task_groups(title), projects(name, scope))',
    )
    .eq('id', comment.data.id)
    .single()
  assert.ok(!notif.error, `notification embed failed: ${notif.error?.message}`)
  assert.ok(notif.data.profiles.name, 'nama penulis komentar harus ikut ter-embed')
  assert.equal(notif.data.tasks.title, 'Check Task')
  assert.equal(notif.data.tasks.projects.scope, 'check')
  assert.ok(notif.data.tasks.task_groups.title, 'group title harus ikut ter-embed')

  // Doc tab autosave (upsert on project_id).
  const docSave = await supabase
    .from('docs')
    .upsert({ project_id: projectId, blocks: [{ id: 'b1', type: 'paragraph', content: 'hi' }] }, { onConflict: 'project_id' })
  assert.ok(!docSave.error, `docs upsert failed: ${docSave.error?.message}`)
  const savedDoc = await supabase.from('docs').select('blocks').eq('project_id', projectId).single()
  assert.equal(savedDoc.data.blocks[0].content, 'hi')

  // Opsi C (migrasi 20261231000000): pendaftar baru berperan Member dan TIDAK
  // boleh membuat workspace/project. Diuji dengan akun Member yang belum
  // tergabung di project mana pun (dibuat sekali, dipakai ulang).
  memberClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  const memberEmail = 'invisual.check.member@gmail.com'
  const memberPassword = 'check-Password-1234'
  let memberAuth = await memberClient.auth.signInWithPassword({ email: memberEmail, password: memberPassword })
  if (memberAuth.error) {
    memberAuth = await memberClient.auth.signUp({
      email: memberEmail,
      password: memberPassword,
      options: { data: { name: 'Check Member' } },
    })
  }
  assert.ok(!memberAuth.error, `akun uji member gagal: ${memberAuth.error?.message}`)
  if (!memberAuth.data.session) {
    console.log('SKIP uji pendaftar baru: email confirmation enabled.')
  } else {
    const memberProfile = await memberClient
      .from('profiles')
      .select('role')
      .eq('id', memberAuth.data.user.id)
      .single()
    assert.equal(memberProfile.data.role, 'member')

    const wsDenied = await memberClient
      .from('workspaces')
      .insert({ name: 'Check WS Member', owner_id: memberAuth.data.user.id })
      .select()
    assert.ok(wsDenied.error, 'pendaftar baru seharusnya ditolak membuat workspace')

    const projDenied = await memberClient
      .from('projects')
      .insert({ name: 'Check Project Member', scope: 'check', owner_id: memberAuth.data.user.id })
      .select()
    assert.ok(projDenied.error, 'pendaftar baru seharusnya ditolak membuat project')
  }

  console.log('PASS: schema, RLS, and triggers behave as expected.')
} finally {
  if (projectId) await supabase.from('projects').delete().eq('id', projectId)
  if (workspaceId) await supabase.from('workspaces').delete().eq('id', workspaceId)
  if (memberClient) await memberClient.auth.signOut()
  await supabase.auth.signOut()
}
