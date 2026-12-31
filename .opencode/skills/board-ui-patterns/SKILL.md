---
name: Board UI Patterns
description: Membuat atau memperbaiki UI project INVISUAL dengan Tailwind CSS v4, Base UI/shadcn, Lucide, pola portal modal/popover, layout sidebar tetap, responsif, dan aksesibilitas.
---

# Board UI Patterns

## Kemampuan

Mengimplementasikan komponen dan interaksi UI yang konsisten dengan desain aplikasi: styling
Tailwind CSS v4, komponen `components/ui`, modal/dropdown/popover berbasis portal, tata letak
Home/board, responsive breakpoint, state loading/error/empty, dan aksesibilitas.

## Kapan digunakan

- Menambah/mengubah elemen UI di `app/home/page.tsx`, `app/project/[scope]/[card]/page.tsx`,
  `app/profile/page.tsx`, `app/signin/page.tsx`, atau komponen di `components/`.
- Membuat modal, dropdown, popover sel tabel, menu workspace, tooltip, toast.
- Memperbaiki layout (sidebar, scroll, z-index, elemen terpotong/tertimpa, layar kecil).
- Merapikan teks, state, atau aksesibilitas.

## Instruksi pelaksanaan

1. Baca komponen terdekat yang sudah ada (`components/workspace-selector.tsx`,
   `components/notification-panel.tsx`, `components/project-members.tsx`, `components/ui/button.tsx`
   dan bagian halaman yang akan diubah). Jangan membuat pola baru bila pola lama sudah ada.
2. Tailwind v4 bersifat CSS-first: token/utility global ada di `app/globals.css` (mis.
   `no-scrollbar`, `scrollbar-visible`). Jangan membuat `tailwind.config` baru; gunakan util
   `cn()` dari `lib/utils.ts` untuk menggabungkan kelas.
3. Gunakan palet dan gaya yang sudah ada: permukaan gelap internal (`#1a1b1f`, `#191a1e`,
   `neutral-700/80`, teks putih/neutral), aksen sesuai konteks; halaman publik/auth mengikuti
   desain terang/hitam existing. Ikon dari `lucide-react`. Tombol dasar dari
   `components/ui/button.tsx` (Base UI + CVA) bila cocok.
4. **Modal/dropdown/popover** yang berada di dalam container `overflow` atau sidebar `sticky`
   wajib memakai `createPortal(..., document.body)` (render setelah mounted) dengan `position:
   fixed`. Hitung posisi dari `getBoundingClientRect()` elemen pemicu; buka ke atas bila ruang
   bawah kurang; jepit di dalam viewport (margin ±8px); tutup saat scroll/resize bila posisi
   menjadi tidak akurat. Di sel Main Table, tutup popover lain sebelum membuka yang baru dan
   jangan memakai `position: absolute` di `<td>`.
5. Hierarki z-index yang dipakai: overlay modal `z-[100]`/`[110]`/`[120]`; overlay dropdown
   board `z-[130]` + menu `z-[131]`; overlay popover tabel `z-[140]` + popover `z-[141]`;
   pertahankan urutan ini. Jangan menaruh modal di dalam elemen yang punya `transform`/`sticky`
   tanpa portal.
6. Layout Home/board di desktop: akar `min-h-screen lg:h-screen lg:overflow-hidden`, sidebar
   `lg:sticky lg:top-16 lg:h-[calc(100dvh-4rem)] lg:self-start lg:overscroll-contain` dengan
   `lg:overflow-y-auto lg:overflow-x-hidden`; hanya `<main>` yang menggulir. Mobile tetap
   bertumpuk. Gunakan breakpoint `sm:`, `lg:`, `xl:` seperti kode existing.
7. Aksesibilitas: tombol ikon punya `aria-label`, modal `role="dialog"` + `aria-modal="true"`,
   dukung `Escape` untuk menutup panel/modal bila pattern existing melakukannya, jangan menghapus
   atribut aksesibilitas yang sudah ada.
8. Copy UI berbahasa Indonesia dengan istilah baku yang sudah dipakai (`New item`, `New Scope`,
   `Muat contoh`, `Arsip`, `Tugas Saya`, `My Member`, dll.). Tampilkan loading (`Loader2`/status),
   error yang jelas, dan empty state yang akurat (jangan menampilkan "Belum ada ..." padahal
   datanya ada tetapi belum dipilih — lihat `emptyLabel` vs `noSelectionLabel`).
9. Karena halaman board sangat besar (~8900 baris), lakukan edit terarah: cari simbol dengan
   grep, baca konteks, ubah bagian kecil, jangan menulis ulang seluruh file. Fitur baru yang
   reusable sebaiknya diekstrak ke `components/` bila tidak terlalu terikat state halaman.

## Best practices

- Pertahankan konsistensi visual dengan komponen tetangga (radius, border, shadow, animasi
  `animate-in fade-in ...`).
- Bersihkan event listener/interval/observer di `useEffect` cleanup; hindari state update
  setelah unmount.
- Gunakan `next/image` untuk aset `public/`.
- Uji minimal lebar desktop (1100–1920px) dan perilaku mobile; cek elemen tidak keluar layar.

## Batasan — jangan dilakukan

- Jangan menambah design system, UI library, atau state library baru tanpa persetujuan.
- Jangan mengimpor `shadcn` saat runtime (itu CLI di devDependencies).
- Jangan mengembalikan popover ke `position: absolute` di dalam tabel/sidebar overflow.
- Jangan menurunkan/menghapus z-index yang sudah disetel untuk menghindari tumpang tindih.
- Jangan menghapus `aria-label`, `role`, `aria-modal`, atau atribut aksesibilitas lain.
- Jangan memakai `dangerouslySetInnerHTML`; jangan menampilkan tanggal kalender dengan
  `toISOString()`.
- Jangan menambah `tailwind.config` baru (Tailwind v4 CSS-first).

## Contoh

```tsx
// Pola popover portal yang dipakai ulang di board.
function CellPopover({ anchor, onClose, children }: { anchor: DOMRect; onClose: () => void; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null

  const width = 220
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))
  const openUp = anchor.bottom + 260 > window.innerHeight && anchor.top > 260
  const top = openUp ? anchor.top - 260 - 6 : anchor.bottom + 6

  return createPortal(
    <>
      <div className="fixed inset-0 z-[140]" onClick={onClose} />
      <div className="fixed z-[141] rounded-xl border border-neutral-700/80 bg-[#1a1b1f] p-2 shadow-2xl"
        style={{ top, left, width }}>
        {children}
      </div>
    </>,
    document.body,
  )
}
```
