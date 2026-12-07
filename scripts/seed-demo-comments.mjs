// Menambahkan komentar contoh dari beberapa anggota tim.
//
//   node scripts/seed-demo-comments.mjs
//
// Sejak komentar sendiri tidak lagi tampil sebagai notifikasi, feed notifikasi
// hanya berisi aktivitas orang lain. Data demo sebelumnya seluruhnya ditulis
// oleh akun PM, sehingga tab "All Notification" dan "I got a mention" tampak
// kosong saat login sebagai PM. Script ini mengisi komentar dari anggota lain
// pada task yang sudah ada.
//
// Penulis dipilih dari anggota project yang sebenarnya, karena RLS menolak
// komentar dari pengguna yang bukan anggota project tersebut.
//
// Aman dijalankan berkali-kali: komentar dengan isi yang sama pada task yang
// sama dilewati. Script ini tidak menghapus data apa pun.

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

const PM = { email: 'pm.demo@invisual.test', password: 'Manager2026!', name: 'Hasna Sakinah' }
const MEMBER_PASSWORD = 'Member2026!'

// Project yang diberi komentar (nama project di database).
const PROJECTS = ['Aqua', 'Unheir', 'Ranum', 'Glowup', 'Arunika', 'Kopibara']

// Kalimat review yang wajar untuk task desain apa pun.
const BODIES = [
  'Sudah saya review, secara keseluruhan sesuai brief. Ada satu catatan kecil di bagian margin.',
  'Saya sudah unggah berkas revisi terbaru, silakan dicek kembali.',
  'Bagian tipografi sudah dirapikan. Jarak antarhuruf sekarang lebih enak dibaca.',
  'Menurut saya arah warnanya sudah tepat, tinggal penyesuaian kontras di latar gelap.',
  'Aset pendukung sudah lengkap. Tinggal menunggu persetujuan akhir dari klien.',
]

// Pertanyaan ke PM. Dibuat berbeda per project agar feed tidak terlihat seperti
// teks yang disalin berulang.
const TO_PM = [
  'mohon dicek apakah versi ini sudah bisa dipakai untuk presentasi klien.',
  'apakah warna latar ini sudah aman untuk cetak? Saya ragu di bagian gradasinya.',
  'saya butuh keputusan soal pilihan huruf. Mana yang lebih cocok, yang ramping atau yang tebal?',
  'apakah perlu saya siapkan versi monokrom juga untuk kebutuhan dokumen resmi?',
  'bagian penutup masih terasa kosong. Boleh saya tambahkan elemen grafis di sana?',
  'tolong konfirmasi ukuran akhirnya, saya sudah siap ekspor ke beberapa format.',
]

// Ajakan ke anggota lain.
const TO_PEER = [
  'bagian ini sudah saya sesuaikan, tolong dilihat lagi ya.',
  'saya sudah rapikan jarak antarblok, menurutmu masih perlu diubah?',
  'tolong bantu cek konsistensi warnanya di halaman berikutnya.',
  'berkas pendukungnya sudah saya taruh di lampiran, silakan dipakai.',
  'aku sudah coba dua alternatif, kamu lebih setuju yang mana?',
]

const mk = () =>
  createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  })

// Koneksi ke Supabase kadang gagal sesaat; ulangi beberapa kali.
const retry = async (fn, attempts = 4) => {
  let last
  for (let i = 1; i <= attempts; i++) {
    try {
      const r = await fn()
      if (!r?.error) return r
      if (r.error.code && !['PGRST301', 'PGRST303'].includes(r.error.code)) return r
      last = r.error
    } catch (e) {
      last = e
    }
    await new Promise((r) => setTimeout(r, 2000 * i))
  }
  return { error: last, data: null }
}

const main = async () => {
  const pm = mk()
  const login = await retry(() =>
    pm.auth.signInWithPassword({ email: PM.email, password: PM.password }),
  )
  if (login.error) throw new Error(`login PM gagal: ${login.error.message}`)
  console.log(`login: ${PM.email}`)

  const projects = await retry(() =>
    pm.from('projects').select('id, name, scope').order('created_at'),
  )
  if (projects.error) throw new Error(projects.error.message)

  const clients = new Map([[PM.email, pm]])
  const clientFor = async (email) => {
    if (clients.has(email)) return clients.get(email)
    const c = mk()
    const r = await retry(() =>
      c.auth.signInWithPassword({ email, password: MEMBER_PASSWORD }),
    )
    if (r.error) throw new Error(`login ${email} gagal: ${r.error.message}`)
    clients.set(email, c)
    return c
  }

  const put = async (author, taskId, body) => {
    const client = await clientFor(author.email)
    const me = (await client.auth.getUser()).data.user
    if (!me) return 'gagal-login'

    const existing = await retry(() =>
      pm
        .from('comments')
        .select('id')
        .eq('task_id', taskId)
        .eq('author_id', me.id)
        .eq('body', body)
        .limit(1),
    )
    if ((existing.data ?? []).length > 0) return 'sudah-ada'

    const ins = await retry(() =>
      client.from('comments').insert({ task_id: taskId, body, author_id: me.id }),
    )
    return ins.error ? `gagal: ${ins.error.message}` : 'baru'
  }

  let inserted = 0
  let skipped = 0
  let failed = 0

  for (const [index, name] of PROJECTS.entries()) {
    const project = (projects.data ?? []).find((p) => p.name === name)
    if (!project) {
      console.log(`  lewati: project "${name}" tidak ditemukan`)
      continue
    }

    const members = await retry(() =>
      pm
        .from('project_members')
        .select('status, profiles!project_members_user_id_fkey(name, email)')
        .eq('project_id', project.id),
    )
    const people = (members.data ?? [])
      .filter((m) => (m.status ?? 'active') === 'active' && m.profiles?.email)
      .map((m) => ({ name: m.profiles.name, email: m.profiles.email }))
      .filter((p) => p.email !== PM.email)
      .sort((a, b) => a.name.localeCompare(b.name))

    if (people.length === 0) {
      console.log(`  lewati: "${name}" belum punya anggota selain PM`)
      continue
    }

    const tasks = await retry(() =>
      pm
        .from('tasks')
        .select('id, title')
        .eq('project_id', project.id)
        .order('created_at')
        .limit(5),
    )
    const task = (tasks.data ?? [])[0]
    if (!task) {
      console.log(`  lewati: "${name}" belum punya task`)
      continue
    }

    // Satu komentar review dari anggota pertama.
    const plans = [{ author: people[0], body: BODIES[index % BODIES.length] }]

    // Mention ke PM: sumber isi tab "I got a mention" milik PM.
    if (people[1]) {
      plans.push({
        author: people[1],
        body: `@${PM.name} ${TO_PM[index % TO_PM.length]}`,
      })
      // Mention antaranggot: memastikan anggota lain juga punya isi tab Mention.
      plans.push({
        author: people[1],
        body: `@${people[0].name} ${TO_PEER[index % TO_PEER.length]}`,
      })
    }

    for (const plan of plans) {
      const result = await put(plan.author, task.id, plan.body)
      if (result === 'baru') {
        inserted++
        console.log(`  + ${plan.author.name} → ${name} / ${task.title}`)
      } else if (result === 'sudah-ada') {
        skipped++
      } else {
        failed++
        console.log(`  GAGAL ${plan.author.email} @ ${name}: ${result}`)
      }
    }
  }

  console.log(`\nkomentar baru: ${inserted}, dilewati (sudah ada): ${skipped}, gagal: ${failed}`)
}

main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
