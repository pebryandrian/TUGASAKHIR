import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Slug dipakai di URL (/project/<scope>/<card>). Nilai tersimpan di database
// ("Studio Client", "Aqua") harus dibandingkan lewat slug agar cocok dengan URL.
export function slugify(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export interface RecentProject {
  scope: string // slug, dipakai di URL
  card: string // slug, dipakai di URL
  name: string
  scopeTitle: string
}

const RECENT_KEY = 'invisual.recent-projects'

export function listRecentProjects(): RecentProject[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
  } catch {
    return []
  }
}

// Dipanggil saat halaman project dibuka. Terbaru di depan, tanpa duplikat.
export function recordRecentProject(entry: RecentProject): void {
  const rest = listRecentProjects().filter(
    (r) => r.scope !== entry.scope || r.card !== entry.card,
  )
  localStorage.setItem(RECENT_KEY, JSON.stringify([entry, ...rest].slice(0, 8)))
}

// ======================== ASAL NAVIGASI KE BOARD ========================
// Next.js tidak lagi mengisi `history.state.idx`, sehingga board tidak bisa
// menebak apakah ia dibuka dari daftar project (modal Scope Of Work) atau dari
// tautan langsung. Home karena itu menandai tujuan navigasinya: path board yang
// dibuka beserta nama scope-nya.
//
// Penanda dipakai SEKALI, hanya bila path-nya cocok dengan board yang sedang
// dibuka, dan hanya berlaku singkat (15 detik). Masa berlaku ini mencegah
// penanda basi ikut terpakai ketika board dibuka ulang lewat tautan/refresh
// beberapa saat kemudian.
const BOARD_ORIGIN_KEY = 'invisual.board-origin'
const BOARD_ORIGIN_TTL_MS = 15_000

export interface BoardOrigin {
  /** Path board yang dibuka dari Home, mis. "/project/client/kopibara". */
  path: string
  /** Nama scope asal, dipakai untuk membuka lagi modal Scope Of Work. */
  scope: string
  at: number
}

export function markBoardOpenedFromHome(path: string, scope: string): void {
  try {
    sessionStorage.setItem(
      BOARD_ORIGIN_KEY,
      JSON.stringify({ path, scope, at: Date.now() } satisfies BoardOrigin),
    )
  } catch {
    /* sessionStorage bisa diblokir; tombol kembali tetap berfungsi */
  }
}

/** Baca sekaligus hapus penanda asal. `null` bila tidak ada atau sudah basi. */
export function takeBoardOrigin(): BoardOrigin | null {
  try {
    const raw = sessionStorage.getItem(BOARD_ORIGIN_KEY)
    sessionStorage.removeItem(BOARD_ORIGIN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as BoardOrigin
    if (!parsed?.path || !parsed?.scope) return null
    if (Date.now() - (parsed.at ?? 0) > BOARD_ORIGIN_TTL_MS) return null
    return parsed
  } catch {
    return null
  }
}

// Alamat Home yang langsung menampilkan daftar project sebuah scope. Dipakai
// tombol kembali di board: Home membaca `?scope=` saat dipasang, sehingga modal
// Scope Of Work sudah terbuka pada render pertama — beranda tidak sempat tampil
// lebih dulu. Alamat ini juga bisa di-refresh tanpa kehilangan konteks.
export function homeScopeHref(scope: string): string {
  return `/home?scope=${encodeURIComponent(scope)}`
}

// Board mencatat dirinya saat dipasang. Dipakai tombol kembali untuk memutuskan:
//   * penanda dari Home cocok  -> kembali ke daftar project scope itu;
//   * board sebelumnya berbeda -> kembali ke board sebelumnya (mis. dari
//     panel notifikasi);
//   * selain itu (tautan langsung / refresh) -> ke Home.
//
// `window.history.length` sengaja TIDAK dipakai: nilainya tetap > 1 setelah
// navigasi apa pun, sehingga board yang dibuka lewat tautan langsung ikut
// "kembali" ke halaman sebelumnya — termasuk ke `/home?scope=...` yang membuat
// modal scope terbuka padahal pengguna tidak memintanya.
const BOARD_VISIT_KEY = 'invisual.board-visit'
const BOARD_VISIT_TTL_MS = 10_000

export function rememberBoardVisit(path: string): void {
  try {
    sessionStorage.setItem(BOARD_VISIT_KEY, JSON.stringify({ path, at: Date.now() }))
  } catch {
    /* abaikan */
  }
}

/** True bila board ini dibuka tepat setelah board LAIN yang masih baru. */
export function cameFromAnotherBoard(path: string): boolean {
  try {
    const raw = sessionStorage.getItem(BOARD_VISIT_KEY)
    if (!raw) return false
    const prev = JSON.parse(raw) as { path?: string; at?: number }
    if (!prev?.path || prev.path === path) return false
    return Date.now() - (prev.at ?? 0) <= BOARD_VISIT_TTL_MS
  } catch {
    return false
  }
}
