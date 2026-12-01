'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { AtSign, Bookmark, ChevronDown, ChevronRight, Loader2, Reply, ThumbsUp, UserPlus, X } from 'lucide-react'
import {
  addComment,
  getSessionProfile,
  likeComment,
  listMyInvitations,
  listNotifications,
  respondToInvitation,
  type InvitationItem,
  type NotificationItem,
} from '@/lib/db'
import { slugify } from '@/lib/utils'

const STORE_KEY = 'invisual.notifications'

type Tab = 'all' | 'invitation' | 'mention' | 'bookmarked'

// Baca/tulis preferensi lokal (bookmark + waktu terakhir panel dibuka).
function readStore(): { bookmarks: string[]; seenAt: string } {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
    return { bookmarks: raw.bookmarks ?? [], seenAt: raw.seenAt ?? '' }
  } catch {
    return { bookmarks: [], seenAt: '' }
  }
}

function relativeTime(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  // "0m" terbaca seperti kesalahan; kurang dari satu menit cukup "baru saja".
  if (minutes < 1) return 'baru saja'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / 1440)}d`
}

function Avatar({ name, src, size = 40 }: { name: string; src: string | null; size?: number }) {
  if (src) {
    return (
      <div className="rounded-full overflow-hidden border border-neutral-700 shrink-0" style={{ width: size, height: size }}>
        <Image src={src} alt={name} width={size} height={size} className="w-full h-full object-cover" />
      </div>
    )
  }
  return (
    <div
      className="rounded-full bg-neutral-700 border border-neutral-600 flex items-center justify-center text-xs font-semibold text-neutral-200 shrink-0"
      style={{ width: size, height: size }}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  )
}

export function NotificationPanel({
  open,
  onClose,
  onInvitationsChanged,
}: {
  open: boolean
  onClose: () => void
  // Dipanggil setelah undangan diterima/ditolak supaya daftar project di Home
  // dan badge lonceng ikut diperbarui tanpa perlu memuat ulang halaman.
  onInvitationsChanged?: () => void
}) {
  const [tab, setTab] = useState<Tab>('all')
  const [board, setBoard] = useState<string | null>(null)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [items, setItems] = useState<NotificationItem[]>([])
  const [invitations, setInvitations] = useState<InvitationItem[]>([])
  const [responding, setResponding] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [myName, setMyName] = useState('')
  const [myAvatar, setMyAvatar] = useState<string | null>(null)
  const [bookmarks, setBookmarks] = useState<string[]>([])
  const [seenAt, setSeenAt] = useState('')
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const wasOpen = useRef(false)

  useEffect(() => {
    if (!open) return
    const store = readStore()
    setBookmarks(store.bookmarks)
    setSeenAt(store.seenAt)
    setNotice('')
    setLoading(true)
    Promise.all([
      listNotifications(),
      getSessionProfile().catch(() => null),
      listMyInvitations().catch(() => [] as InvitationItem[]),
    ])
      .then(([rows, profile, invites]) => {
        setItems(rows)
        setMyName(profile?.name ?? '')
        setMyAvatar(profile?.avatar_url ?? null)
        setInvitations(invites)
      })
      .catch((e) => setNotice(e?.message || 'Gagal memuat notifikasi.'))
      .finally(() => setLoading(false))
  }, [open])

  // Terima / tolak undangan dari Project Manager.
  const onRespondInvitation = async (projectId: string, accept: boolean) => {
    setResponding(projectId)
    setNotice('')
    try {
      await respondToInvitation(projectId, accept)
      setInvitations((prev) => prev.filter((i) => i.project_id !== projectId))
      setNotice(
        accept
          ? 'Undangan diterima. Project sekarang muncul di halaman Home.'
          : 'Undangan ditolak.',
      )
      onInvitationsChanged?.()
    } catch (e: any) {
      setNotice(e?.message || 'Gagal memproses undangan.')
    } finally {
      setResponding(null)
    }
  }

  // Tandai sudah dibaca saat panel ditutup, bukan saat dibuka.
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    const now = new Date().toISOString()
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...readStore(), seenAt: now }))
    setSeenAt(now)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const boards = useMemo(
    () => Array.from(new Set(items.map((i) => i.board))).filter(Boolean),
    [items],
  )

  const visible = useMemo(
    () =>
      items.filter((i) => {
        if (tab === 'mention') {
          // Tombol @ menyisipkan nama lengkap ("@Hasna Sakinah"), tetapi orang
          // biasa mengetik nama depan ("@Hasna"). Keduanya harus cocok, dan
          // pencocokan tidak boleh peka huruf besar/kecil.
          const body = i.body.toLowerCase()
          const full = myName.trim().toLowerCase()
          const first = full.split(/\s+/)[0] ?? ''
          const mentioned =
            (full.length > 0 && body.includes(`@${full}`)) ||
            (first.length > 0 && body.includes(`@${first}`))
          if (!mentioned) return false
        }
        if (tab === 'bookmarked' && !bookmarks.includes(i.id)) return false
        if (board && i.board !== board) return false
        if (unreadOnly && seenAt && i.created_at <= seenAt) return false
        return true
      }),
    [items, tab, myName, bookmarks, board, unreadOnly, seenAt],
  )

  if (!open) return null

  const toggleBookmark = (id: string) => {
    const next = bookmarks.includes(id) ? bookmarks.filter((b) => b !== id) : [...bookmarks, id]
    setBookmarks(next)
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...readStore(), bookmarks: next }))
  }

  const onLike = async (item: NotificationItem) => {
    const next = item.likes + 1
    setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, likes: next } : p)))
    try {
      await likeComment(item.id, next)
    } catch (e: any) {
      setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, likes: item.likes } : p)))
      setNotice(e?.message || 'Gagal menyimpan like.')
    }
  }

  const onReply = async (item: NotificationItem) => {
    const body = (drafts[item.id] || '').trim()
    if (!body) return
    setDrafts((d) => ({ ...d, [item.id]: '' }))
    try {
      await addComment(item.task_id, body, item.id)
      setItems(await listNotifications())
      setNotice('Balasan terkirim.')
    } catch (e: any) {
      setNotice(e?.message || 'Gagal mengirim balasan.')
    }
  }

  const tabClass = (t: Tab) =>
    `flex items-center gap-1.5 px-4 py-3 text-sm border-b-2 transition cursor-pointer ${
      tab === t
        ? 'border-blue-500 text-white font-medium'
        : 'border-transparent text-neutral-400 hover:text-neutral-200'
    }`

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-3">
      <div className="w-full h-full max-w-[1800px] max-h-[92vh] bg-[#141517] border border-neutral-800 rounded-2xl shadow-2xl text-white flex flex-col overflow-hidden font-sans">
        <header className="flex items-center gap-10 px-8 pt-5 shrink-0 border-b border-neutral-800/80">
          <h2 className="text-3xl font-bold tracking-tight pb-3">Notification</h2>
          <nav className="flex items-center gap-1 self-end">
            <button type="button" className={tabClass('all')} onClick={() => setTab('all')}>
              All Notification
            </button>
            <button
              type="button"
              className={tabClass('invitation')}
              onClick={() => setTab('invitation')}
            >
              <UserPlus size={15} strokeWidth={1.8} />
              Undangan
              {invitations.length > 0 && (
                <span className="ml-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold leading-none">
                  {invitations.length}
                </span>
              )}
            </button>
            <button type="button" className={tabClass('mention')} onClick={() => setTab('mention')}>
              <AtSign size={15} strokeWidth={1.8} />
              I got a mention
            </button>
            <button type="button" className={tabClass('bookmarked')} onClick={() => setTab('bookmarked')}>
              <Bookmark size={15} strokeWidth={1.8} />
              Bookmarked
            </button>
          </nav>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup notifikasi"
            className="ml-auto self-start mt-2 p-2 text-neutral-400 hover:text-white hover:bg-neutral-800/60 rounded-lg transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </header>

        <div className="flex-1 flex overflow-hidden">
          <aside className="w-64 shrink-0 border-r border-neutral-800/80 p-6 overflow-y-auto scrollbar-visible">
            <p className="text-base font-semibold text-neutral-100 mb-3">Sort by Board</p>
            <div className="space-y-1">
              {[null, ...boards].map((b) => (
                <button
                  key={b ?? 'all'}
                  type="button"
                  onClick={() => setBoard(b)}
                  className={`w-full text-left px-4 py-2 rounded-lg text-sm transition cursor-pointer ${
                    board === b
                      ? 'bg-blue-600 text-white font-medium shadow-sm'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
                  }`}
                >
                  {b ?? 'All Board'}
                </button>
              ))}
            </div>
          </aside>

          <main className="flex-1 overflow-y-auto p-8 scrollbar-visible">
            {notice && <p className="mb-4 text-xs text-red-400">{notice}</p>}

            {tab === 'invitation' ? (
              loading ? (
                <p className="flex items-center gap-2 text-sm text-neutral-400">
                  <Loader2 size={16} className="animate-spin" /> Memuat…
                </p>
              ) : invitations.length === 0 ? (
                <p className="text-sm text-neutral-500">Tidak ada undangan yang menunggu.</p>
              ) : (
                <div className="space-y-4 max-w-4xl">
                  {invitations.map((inv) => (
                    <article
                      key={inv.project_id}
                      className="bg-[#1a1b1f] border border-blue-500/30 rounded-2xl p-5"
                    >
                      <div className="flex items-start gap-3">
                        <span className="w-9 h-9 rounded-lg bg-blue-600/15 text-blue-400 flex items-center justify-center shrink-0">
                          <UserPlus size={17} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-neutral-200">
                            <span className="font-semibold text-white">
                              {inv.invited_by_name ?? 'Project Manager'}
                            </span>{' '}
                            mengundang Anda ke project{' '}
                            <span className="font-semibold text-white">
                              {inv.project_scope ? `${inv.project_scope} / ` : ''}
                              {inv.project_name}
                            </span>{' '}
                            sebagai{' '}
                            <span className="font-semibold text-blue-300">
                              {inv.role === 'project_manager' ? 'Project Manager' : 'Member'}
                            </span>
                            .
                          </p>
                          <p className="text-[11px] text-neutral-500 mt-1">
                            {(() => {
                              const when = relativeTime(inv.invited_at)
                              return when === 'baru saja' ? when : `${when} lalu`
                            })()}
                          </p>

                          <div className="flex items-center gap-2 mt-4">
                            <button
                              type="button"
                              onClick={() => onRespondInvitation(inv.project_id, true)}
                              disabled={responding === inv.project_id}
                              className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-xs font-semibold text-white transition cursor-pointer"
                            >
                              {responding === inv.project_id ? 'Memproses…' : 'Terima'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRespondInvitation(inv.project_id, false)}
                              disabled={responding === inv.project_id}
                              className="h-8 px-4 rounded-lg bg-neutral-800 hover:bg-neutral-700 disabled:opacity-60 text-xs font-semibold text-neutral-300 transition cursor-pointer"
                            >
                              Tolak
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )
            ) : (
            <>
            <button
              type="button"
              onClick={() => setUnreadOnly((v) => !v)}
              className="flex items-center gap-1.5 text-sm text-neutral-300 hover:text-white transition cursor-pointer mb-6"
            >
              {unreadOnly ? 'Show All notification' : 'Show Unread notification'}
              <ChevronDown size={16} className={`transition-transform ${unreadOnly ? 'rotate-180' : ''}`} />
            </button>

            {loading ? (
              <p className="flex items-center gap-2 text-sm text-neutral-400">
                <Loader2 size={16} className="animate-spin" /> Memuat…
              </p>
            ) : visible.length === 0 ? (
              <p className="text-sm text-neutral-500">
                Belum ada notifikasi{unreadOnly ? ' yang belum dibaca' : ''} di sini.
              </p>
            ) : (
              <div className="space-y-5 max-w-4xl">
                {visible.map((item) => {
                  const crumbs = [item.scope, item.group_title, item.task_title].filter(Boolean)
                  const marked = bookmarks.includes(item.id)
                  const taskHref =
                    item.scope && item.board
                      ? `/project/${slugify(item.scope)}/${slugify(item.board)}`
                      : null
                  return (
                    <article
                      key={item.id}
                      className="bg-[#1a1b1f] border border-neutral-800/90 rounded-2xl overflow-hidden"
                    >
                      <div className="p-5">
                        <div className="flex items-center gap-3">
                          <Avatar name={item.author_name} src={item.author_avatar} />
                          <span className="text-sm font-semibold text-neutral-100">{item.author_name}</span>
                          <span className="text-xs text-neutral-500">{relativeTime(item.created_at)}</span>
                          <button
                            type="button"
                            onClick={() => toggleBookmark(item.id)}
                            aria-label={marked ? 'Hapus bookmark' : 'Simpan bookmark'}
                            className="ml-auto p-1.5 rounded-lg text-neutral-500 hover:text-white hover:bg-neutral-800/60 transition cursor-pointer"
                          >
                            <Bookmark
                              size={15}
                              fill={marked ? 'currentColor' : 'none'}
                              className={marked ? 'text-yellow-400' : ''}
                            />
                          </button>
                        </div>

                        {taskHref ? (
                          <Link
                            href={taskHref}
                            onClick={onClose}
                            title="Buka task di board"
                            className="group flex flex-wrap items-center gap-2 mt-3 text-sm text-neutral-400 hover:text-neutral-200 transition cursor-pointer"
                          >
                            {crumbs.map((c, i) => (
                              <span key={`${item.id}-${c}-${i}`} className="flex items-center gap-2">
                                {i > 0 && <ChevronRight size={14} className="text-neutral-600" />}
                                <span className={i === crumbs.length - 1 ? 'text-neutral-200' : ''}>{c}</span>
                              </span>
                            ))}
                            <span className="text-[11px] font-semibold text-blue-400 opacity-0 group-hover:opacity-100 transition">
                              Buka →
                            </span>
                          </Link>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2 mt-3 text-sm text-neutral-400">
                            {crumbs.map((c, i) => (
                              <span key={`${item.id}-${c}-${i}`} className="flex items-center gap-2">
                                {i > 0 && <ChevronRight size={14} className="text-neutral-600" />}
                                <span className={i === crumbs.length - 1 ? 'text-neutral-200' : ''}>{c}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        <p className="mt-4 text-sm text-neutral-200 whitespace-pre-wrap">{item.body}</p>
                      </div>

                      <div className="border-t border-neutral-800/90 px-5 py-3 flex items-center gap-6 text-sm text-neutral-400">
                        <button
                          type="button"
                          onClick={() => onLike(item)}
                          className="flex items-center gap-2 hover:text-white transition cursor-pointer"
                        >
                          <ThumbsUp size={15} strokeWidth={1.8} />
                          Like
                          {item.likes > 0 && <span className="text-xs text-neutral-500">{item.likes}</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => document.getElementById(`reply-${item.id}`)?.focus()}
                          className="flex items-center gap-2 hover:text-white transition cursor-pointer"
                        >
                          <Reply size={15} strokeWidth={1.8} />
                          Reply
                        </button>
                      </div>

                      <div className="border-t border-neutral-800/90 px-5 py-4 flex items-center gap-3">
                        <Avatar name={myName || 'Saya'} src={myAvatar} size={36} />
                        <input
                          id={`reply-${item.id}`}
                          value={drafts[item.id] || ''}
                          onChange={(e) => setDrafts((d) => ({ ...d, [item.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              onReply(item)
                            }
                          }}
                          placeholder="Write a reply"
                          className="flex-1 bg-transparent border border-neutral-700/80 rounded-xl px-4 py-2.5 text-sm text-neutral-200 placeholder:text-neutral-500 outline-none focus:border-blue-500/70 transition"
                        />
                        <button
                          type="button"
                          onClick={() => onReply(item)}
                          className="px-3 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 transition cursor-pointer"
                        >
                          Send
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
            </>
            )}
          </main>
        </div>
      </div>
    </div>
  )
}
