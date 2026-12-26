---
name: Next.js App Router
description: Bekerja aman dengan Next.js 16 App Router di repo ini — route, layout, Server/Client Component, route handler, proxy, redirect, params Promise, dan alur autentikasi.
---

# Next.js App Router

## Kemampuan

Menambah/mengubah route, layout, halaman, route handler, proxy, redirect, dan navigasi pada
project INVISUAL sesuai konvensi Next.js 16.4.6 yang dipakai repo (bukan asumsi versi lama).

## Kapan digunakan

- Menambah halaman/route baru atau mengubah struktur path.
- Mengubah proteksi rute/auth flow/redirect.
- Mengubah Server Component vs Client Component, pemakaian `params`/`searchParams`.
- Menambah route handler API (mis. auth/confirm, signin).

## Instruksi pelaksanaan

1. **Baca dokumentasi Next.js 16 lokal lebih dulu** sesuai `AGENTS.md`:
   `node_modules/next/dist/docs/` (mulai `01-app/01-getting-started/16-proxy.md`,
   `05-server-and-client-components.md`, `15-route-handlers.md`, `03-layouts-and-pages.md`).
2. Petakan route yang ada:
   - `app/page.tsx` landing (client, animasi transisi ke `/signin`).
   - `app/signin/page.tsx` auth dua kolom (`?mode=login|signup|forgot`), `app/signup/page.tsx`
     dan `app/forgot-password/page.tsx` memanggilnya dengan `initialMode`.
   - `app/api/auth/signin/route.ts` (`POST`, validasi server, cookie sesi).
   - `app/auth/confirm/route.ts` (`GET`, `exchangeCodeForSession`, redirect `/home` atau
     `/signin?error=auth`).
   - `app/home/page.tsx`, `app/dashboard/page.tsx` (alias Home), `app/profile/page.tsx`.
   - `app/project/page.tsx` (redirect `/home`), `app/project/[scope]/page.tsx` (redirect ke card
     pertama), `app/project/[scope]/[card]/page.tsx` (board), `.../members/page.tsx`.
3. Di Next.js 16, `params` pada Server Component adalah **Promise**: selalu
   `const { scope, card } = await params`. Jangan menulis akses sinkron `params.scope`.
4. `proxy.ts` di root adalah pengganti middleware Next.js 16. Ia me-refresh sesi Supabase dan
   mengarahkan tamu dari `PROTECTED = ['/home','/project','/profile','/dashboard']` ke
   `/signin?mode=login`, serta pengguna login dari `/signin`/`/signup` ke `/home`. Jangan membuat
   `middleware.ts` baru atau mengganti nama `proxy.ts`. Proxy bukan pengganti otorisasi data —
   RLS tetap penjaga sebenarnya.
5. Gunakan `'use client'` hanya bila komponen membutuhkan state/efek/event browser. Server
   Component dipakai untuk query awal/redirect. Jangan memanggil `lib/supabase/client.ts` dari
   Server Component; gunakan `lib/supabase/server.ts` (async `createClient()`, memakai
   `next/headers` cookies).
6. Navigasi: `useRouter` dari `next/navigation` untuk aksi programatis, `Link` untuk tautan,
   `redirect()` dari `next/navigation` di Server Component/route handler. Segmen URL
   `[scope]` dan `[card]` memakai `slugify()` dari `lib/utils.ts`.
7. Autentikasi:
   - Login wajib lewat `POST /api/auth/signin` (kredensial divalidasi di server, cookie sesi
     ditulis eksplisit ke `NextResponse`; `remember` mengatur `maxAge` 30 hari).
   - Signup/reset/Google tetap memakai Supabase browser client di `app/signin/page.tsx`.
   - Jangan mengubah kontrak cookie/remember me tanpa memahami `lib/supabase/client.ts` dan
     `lib/supabase/server.ts`.
8. `next.config.mjs` saat ini menyetel `typescript.ignoreBuildErrors: true` dan
   `images.unoptimized: true`. Jangan mengubahnya tanpa persetujuan; tetap jalankan
   `npx tsc --noEmit` karena build tidak menggagalkan error tipe.
9. Navigasi Home ↔ board memakai penanda `sessionStorage` dan `/home?scope=...` dari
   `lib/utils.ts`; jangan merusak perilaku "modal scope langsung terbuka tanpa kedipan". Home
   membaca parameter `?scope=` dari `window.location.search` di client.
10. Jika menambah route handler API: validasi input di server, kembalikan `NextResponse.json`
    dengan status yang tepat, jangan membocorkan detail internal/secret ke client.

## Best practices

- Halaman publik/landing dan auth tetap ringan; halaman internal dapat berupa client component
  yang memanggil `lib/db.ts` sesuai pola existing.
- Gunakan metadata di `app/layout.tsx` untuk title/description/icons; jangan menambah layout
  global baru tanpa kebutuhan.
- Pemakaian `next/image` untuk aset `public/` (sudah unoptimized).
- Perbarui `proxy.ts` `PROTECTED`/`AUTH_PAGES` bila menambah rute yang butuh proteksi.

## Batasan — jangan dilakukan

- Jangan menulis `middleware.ts` atau memakai API Next.js lama yang sudah berubah; cek
  `node_modules/next/dist/docs/`.
- Jangan memakai `params` sebagai objek sinkron di Next 16.
- Jangan memanggil `lib/supabase/server.ts` dari file `'use client'`, atau
  `lib/supabase/client.ts` dari Server Component.
- Jangan mengandalkan `proxy.ts` sebagai satu-satunya otorisasi data.
- Jangan mengubah alur login dari route handler ke server action tanpa persetujuan (berbeda dari
  catatan lama di `SPEC.md`).
- Jangan menambah dependensi/routing library baru.
- Jangan mengubah `next.config.mjs` atau menghapus aturan Next di `AGENTS.md`.

## Contoh

```tsx
// app/project/[scope]/page.tsx — pola params Promise + redirect server
export default async function ScopeIndexPage({
  params,
}: {
  params: Promise<{ scope: string }>
}) {
  const { scope } = await params
  const supabase = await createClient()
  const { data } = await supabase.from('projects').select('name, scope')
  const target = (data ?? []).find((p) => slugify(p.scope) === slugify(scope))
  if (target?.name) redirect(`/project/${slugify(target.scope)}/${slugify(target.name)}`)
  redirect('/home')
}
```

```ts
// Route handler: validasi server + respons JSON
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const email = String(body.email ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ ok: false, error: 'Format email tidak valid.' })
  }
  // ... panggil Supabase, tulis cookie ke NextResponse
}
```
