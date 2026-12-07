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
// dibuka beserta nama scope-nya. Penanda hanya dipakai bila path-nya cocok
// dengan board yang sedang dibuka, lalu dihapus.
const BOARD_ORIGIN_KEY = 'invisual.board-origin'

export interface BoardOrigin {
  /** Path board yang dibuka dari Home, mis. "/project/client/kopibara". */
  path: string
  /** Nama scope asal, dipakai untuk membuka lagi modal Scope Of Work. */
  scope: string
}

export function markBoardOpenedFromHome(path: string, scope: string): void {
  try {
    sessionStorage.setItem(BOARD_ORIGIN_KEY, JSON.stringify({ path, scope }))
  } catch {
    /* sessionStorage bisa diblokir */
  }
}

/** Baca sekaligus hapus penanda asal. */
export function takeBoardOrigin(): BoardOrigin | null {
  try {
    const raw = sessionStorage.getItem(BOARD_ORIGIN_KEY)
    sessionStorage.removeItem(BOARD_ORIGIN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as BoardOrigin
    return parsed?.path && parsed?.scope ? parsed : null
  } catch {
    return null
  }
}

// ======================== KEMBALI DARI BOARD ========================
// Tombol panah di header board harus mengembalikan pengguna ke layar tempat ia
// meninggalkan Home — yaitu daftar project pada scope tersebut (modal Scope Of
// Work), bukan bagian atas beranda. Nama scope dititipkan sebentar di
// sessionStorage: board menulisnya tepat sebelum kembali, lalu Home membacanya
// sekali saat mount untuk membuka modal scope yang sama.
//
// Hanya sekali pakai, jadi tidak mengganggu kunjungan Home berikutnya.
const RETURN_SCOPE_KEY = 'invisual.return-scope'

export function rememberReturnScope(scope: string): void {
  try {
    sessionStorage.setItem(RETURN_SCOPE_KEY, scope)
  } catch {
    /* sessionStorage bisa diblokir; kembali ke Home tetap berfungsi */
  }
}

/** Baca sekaligus hapus. `null` bila tidak ada titipan. */
export function takeReturnScope(): string | null {
  try {
    const value = sessionStorage.getItem(RETURN_SCOPE_KEY)
    if (value) sessionStorage.removeItem(RETURN_SCOPE_KEY)
    return value
  } catch {
    return null
  }
}

/** Buang titipan basi (mis. ketika kembali ternyata mendarat di board lain). */
export function clearReturnScope(): void {
  try {
    sessionStorage.removeItem(RETURN_SCOPE_KEY)
  } catch {
    /* abaikan */
  }
}

// Nama event yang dikirim ke Home tepat sebelum kembali. Home mendengarkan event
// ini supaya modal scope tetap terbuka walaupun halaman Home dipulihkan dari
// cache router (komponennya tidak di-mount ulang, jadi efek mount tidak jalan).
export const RETURN_SCOPE_EVENT = 'invisual:return-scope'

export function announceReturnScope(scope: string): void {
  rememberReturnScope(scope)
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(RETURN_SCOPE_EVENT, { detail: scope }))
}

