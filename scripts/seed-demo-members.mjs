// Membuat anggota tim contoh yang sungguhan untuk bagian "My Member".
//
//   node scripts/seed-demo-members.mjs
//
// Akun yang dibuat (aman dijalankan berkali-kali; akun lama dipakai ulang):
//   Dinda Ayu Pramesti  dinda@invisual.test   / Member2026!
//   Rangga Prasetyo     rangga@invisual.test  / Member2026!
//   Nadia Kusuma        nadia@invisual.test   / Member2026!
//   Fajar Ramadhan      fajar@invisual.test   / Member2026!
//   Sinta Maharani      sinta@invisual.test   / Member2026!
//
// Setiap akun:
//   1. didaftarkan sebagai pengguna Supabase Auth (bisa login sungguhan),
//   2. ditambahkan sebagai anggota pada project milik akun PM demo,
//   3. diberi beberapa tugas yang belum punya penanggung jawab,
// sehingga My Member menampilkan tim yang nyata, bukan daftar kosong.
//
// Script ini TIDAK menghapus project atau data lain.

import { readFileSync } from 'node:fs'
import dns from 'node:dns'
import { createClient } from '@supabase/supabase-js'

dns.setDefaultResultOrder('ipv4first')

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)

const PM = { email: 'pm.demo@invisual.test', password: 'Manager2026!' }
const MEMBER_PASSWORD = 'Member2026!'

// Nama sengaja bervariasi (depan-tengah-belakang) agar daftar terlihat nyata.
const MEMBERS = [
  { name: 'Dinda Ayu Pramesti', email: 'dinda@invisual.test' },
  { name: 'Rangga Prasetyo', email: 'rangga@invisual.test' },
  { name: 'Nadia Kusuma', email: 'nadia@invisual.test' },
  { name: 'Fajar Ramadhan', email: 'fajar@invisual.test' },
  { name: 'Sinta Maharani', email: 'sinta@invisual.test' },
]

const mk = () =>
  createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  })

// Koneksi Supabase kadang gagal sesaat ("fetch failed"); ulangi beberapa kali.
const withRetry = async (fn, label, attempts = 5) => {
  let last
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fn()
      if (!res?.error) return res
      last = res.error
    } catch (err) {
      last = err
    }
    await new Promise((r) => setTimeout(r, 2500 * i))
  }
  throw new Error(`${label}: ${last?.message ?? last}`)
}

const signUpOrIn = async (client, account) => {
  const up = await client.auth.signUp({
    email: account.email,
    password: MEMBER_PASSWORD,
    options: { data: { name: account.name } },
  })
  if (!up.error && up.data.session) return up.data.session.user
  const login = await withRetry(
    () => client.auth.signInWithPassword({ email: account.email, password: MEMBER_PASSWORD }),
    `login ${account.email}`,
  )
  return login.data.user
}

// --- Login sebagai PM demo -------------------------------------------------
const pm = mk()
const pmLogin = await withRetry(
  () => pm.auth.signInWithPassword(PM),
  'login PM',
)
const pmUser = pmLogin.data.user
console.log(`PM: ${PM.email}`)

// --- Buat / pakai ulang akun anggota --------------------------------------
const created = []
for (const def of MEMBERS) {
  const client = mk()
  const user = await signUpOrIn(client, def)
  // Pastikan nama profil sesuai (trigger sign up memakai metadata, tapi profil
  // lama bisa saja bernama lain).
  await withRetry(
    () => pm.from('profiles').update({ name: def.name }).eq('id', user.id),
    `update profile ${def.email}`,
  )
  created.push({ ...def, id: user.id })
  console.log(`  anggota: ${def.name.padEnd(22)} ${def.email}`)
}

// --- Project milik PM -----------------------------------------------------
const projectsRes = await withRetry(
  () => pm.from('projects').select('id, name, scope').eq('owner_id', pmUser.id).order('created_at'),
  'projects',
)
const projects = projectsRes.data ?? []
console.log(`\nproject milik PM: ${projects.length}`)

// --- Tambahkan anggota ke project (2 orang per project, bergilir) ---------
let membershipWrites = 0
for (let i = 0; i < projects.length; i++) {
  const project = projects[i]
  const pair = [created[i % created.length], created[(i + 1) % created.length]]

  for (const member of pair) {
    const res = await withRetry(
      () =>
        pm
          .from('project_members')
          .upsert(
            { project_id: project.id, user_id: member.id, role: 'member' },
            { onConflict: 'project_id,user_id' },
          ),
      `project_members ${project.name}/${member.name}`,
    )
    if (!res.error) membershipWrites += 1
  }
}
console.log(`keanggotaan project ditulis: ${membershipWrites}`)

// --- Beri tugas kepada anggota -------------------------------------------
// Hanya tugas yang belum punya penanggung jawab, maksimal 2 per project, agar
// pembagiannya merata dan tidak menimpa penugasan yang sudah ada.
let assigned = 0
for (let i = 0; i < projects.length; i++) {
  const project = projects[i]
  const tasksRes = await withRetry(
    () =>
      pm
        .from('tasks')
        .select('id, title')
        .eq('project_id', project.id)
        .is('assignee_id', null)
        .order('position')
        .limit(2),
    `tasks ${project.name}`,
  )
  const tasks = tasksRes.data ?? []
  for (let k = 0; k < tasks.length; k++) {
    const member = created[(i + k) % created.length]
    await withRetry(
      () => pm.from('tasks').update({ assignee_id: member.id }).eq('id', tasks[k].id),
      `assign ${tasks[k].title}`,
    )
    assigned += 1
  }
}
console.log(`tugas yang ditugaskan ke anggota: ${assigned}`)

console.log('\nSelesai. Akun anggota (password sama untuk semua):')
for (const m of MEMBERS) console.log(`  ${m.email.padEnd(24)} ${MEMBER_PASSWORD}   ${m.name}`)
