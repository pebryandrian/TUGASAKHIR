'use client'

import { useState, useMemo, useEffect, useRef, Fragment } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  canCreateProject,
  findProject,
  loadBoard,
  listWorkspaces,
  ensureDefaultWorkspace,
  createWorkspace,
  createTask,
  updateTask as updateTaskRow,
  deleteTasks,
  createGroup,
  createStatus,
  deleteStatus,
  updateStatusColor,
  addSubtask as addSubtaskRow,
  setSubtaskDone,
  deleteSubtask as deleteSubtaskRow,
  updateSubtask as updateSubtaskRow,
  addComment as addCommentRow,
  likeComment,
  uploadAttachment,
  addAttachmentLink,
  linkUrlFromPath,
  normalizeLink,
  getAttachmentUrl,
  deleteAttachmentWithFile,
  uploadDocFile,
  getDocFileUrl,
  saveDoc,
  getSessionProfile,
  listFavoriteProjects,
  setProjectFavorite,
  type Workspace,
  type Priority,
} from '@/lib/db'
import { recordRecentProject, cameFromAnotherBoard, homeScopeHref, rememberBoardVisit, takeBoardOrigin, slugify } from '@/lib/utils'
import { getSubtaskColumns, MISSING_SUBTASK_COLUMNS_MESSAGE, MISSING_BUCKET_MESSAGE } from '@/lib/db'
import { roleLabel, useProjectPermissions } from '@/lib/permissions'
import { applyProjectTemplate, pickTemplate } from '@/lib/template'
import { NotificationPanel } from '@/components/notification-panel'
import { signOut } from '@/lib/auth'
import {
  Bell,
  ThumbsUp,
  Users,
  Search,
  Home,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  MoreHorizontal,
  Plus,
  ArrowLeft,
  User as UserIcon,
  Filter,
  ArrowUpDown,
  Check,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  ListTodo,
  AtSign,
  Clock,
  Download,
  Calendar as CalendarIcon,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Trash2,
  ImageIcon,
  FileText,
  Minus,
  Sparkles,
  Quote as QuoteIcon,
  Heading1,
  Heading2,
  Heading3,
  Type,
  X,
  CheckSquare,
  Edit3,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Mail,
  Settings,
  Folder,
  Tag,
  Circle,
  Paperclip,
  Smile,
  Send,
  ChevronsRight,
  LayoutGrid,
  Flag,
  LogOut,
  Loader2,
  AlertCircle,
  ShieldCheck,
  Link2,
  Upload,
  Star,
} from 'lucide-react'

// ======================== STATUS CONFIGURATION ========================
export type TaskStatus = string

export interface StatusDef {
  id: string
  label: string
  colorCode: string
}

// Kolom status baku sesuai skripsi: To Do -> In Progress -> Review -> Done.
// Daftar ini dipakai bersama oleh Main Table dan dropdown status.
export const initialStatusList: StatusDef[] = [
  { id: 'todo',        label: 'To Do',       colorCode: '#64748b' },
  { id: 'in-progress', label: 'In Progress', colorCode: '#3b82f6' },
  { id: 'review',      label: 'Review',      colorCode: '#ffa114' },
  { id: 'done',        label: 'Done',        colorCode: '#22c55e' },
]

// Colour palette for the add-label modal
export const COLOR_PALETTE = [
  '#ea384c', '#f97316', '#ffa114', '#eab308', '#22c55e',
  '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899',
  '#64748b', '#78716c', '#b91c1c', '#0284c7', '#16a34a',
  '#7c3aed', '#db2777', '#0891b2', '#059669', '#d97706',
]

// 40 colors palette (5 columns x 8 rows) matching Monday.com color picker
export const MONDAY_PALETTE = [
  '#9333ea', '#ec4899', '#f43f5e', '#f97316', '#fb923c',
  '#06b6d4', '#10b981', '#84cc16', '#eab308', '#f59e0b',
  '#3b82f6', '#6366f1', '#8b5cf6', '#db2777', '#e11d48',
  '#059669', '#0d9488', '#0284c7', '#94a3b8', '#64748b',
  '#475569', '#52525b', '#525252', '#57534e', '#3f3f46',
  '#581c87', '#1e3a8a', '#134e4a', '#14532d', '#7f1d1d',
  '#c084fc', '#6ee7b7', '#fde047', '#7dd3fc', '#f1f5f9',
  '#ffffff', '#27272a', '#0f172a', '#831843', '#064e3b',
]

export const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
]

// ======================== TASK & GROUP INTERFACES ========================
// Helper: get a light text colour for very dark/light bg
export function getContrastText(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.55 ? '#0a0a0a' : '#ffffff'
}

// Konversi tanggal UI ("Mar 28, 2025") <-> ISO (kolom `date` di Postgres).
//
// Penting: konversi harus memakai komponen tanggal LOKAL, bukan
// `toISOString()`. Tanggal UI dibaca sebagai tengah malam waktu setempat
// (WIB = UTC+7); `toISOString()` mengubahnya ke UTC sehingga tanggalnya
// mundur satu hari ("Dec 15, 2026" -> "2026-12-14"). Akibatnya tenggat yang
// dipilih pengguna tersimpan sehari lebih awal.
function toISODate(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(+d) ? null : localISODate(d)
}

/** Format `YYYY-MM-DD` dari komponen tanggal lokal (bukan UTC). */
function localISODate(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function fromISODate(value: string | null): string {
  if (!value) return ''
  // "2026-12-15" diurai manual agar tidak dibaca sebagai UTC (yang akan
  // bergeser ke tanggal sebelumnya pada zona waktu negatif).
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  const d = iso
    ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    : new Date(value)
  return Number.isNaN(+d) ? value : `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}

// Warna ikon flag prioritas (dipakai baris task/subtask di Main Table).
const PRIORITY_FLAG: Record<string, string> = {
  high: 'text-rose-500',
  medium: 'text-amber-400',
  low: 'text-blue-400',
}

// Opsi prioritas yang sama untuk task & subtask (`tasks.priority` NOT NULL default 'medium').
const PRIORITY_OPTIONS: [string, string][] = [
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
]

// Dropdown prioritas bersama: dipakai baris task, baris subtask, dan panel detail.
function PriorityMenu({
  value,
  onSelect,
  showLabel = false,
  align = 'center',
}: {
  value: string | null
  onSelect: (priority: string) => void
  showLabel?: boolean
  align?: 'center' | 'left'
}) {
  const [open, setOpen] = useState(false)
  const label = PRIORITY_OPTIONS.find(([v]) => v === value)?.[1]
  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 hover:opacity-80 transition cursor-pointer"
        title="Ubah prioritas"
        aria-label="Ubah prioritas"
      >
        <Flag size={13} fill="currentColor" className={value ? PRIORITY_FLAG[value] : 'text-neutral-600'} />
        {showLabel && <span className="text-xs text-neutral-200">{label || '—'}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div
            className={`absolute top-full mt-1.5 w-40 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-2 z-30 text-left ${
              align === 'left' ? 'left-0' : 'left-1/2 -translate-x-1/2'
            }`}
          >
            {PRIORITY_OPTIONS.map(([val, text]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  onSelect(val)
                  setOpen(false)
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-neutral-800 transition cursor-pointer text-left"
              >
                <Flag size={12} fill="currentColor" className={PRIORITY_FLAG[val]} />
                <span className="text-neutral-200">{text}</span>
                {value === val && <Check size={12} className="ml-auto text-blue-400" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// Pemilih tanggal kalender untuk sel tanggal Main Table dan baris Dates pada
// panel detail tugas. Sebelumnya kedua tempat itu memakai daftar tanggal tetap
// ("Mar 28, 2025" … "Apr 02, 2025"), sehingga tenggat tugas lama tidak bisa
// diubah ke tanggal sebenarnya. Komponen ini memakai kalender yang sama dengan
// modal New Item (bulan + tahun + grid hari), hanya tanpa input jam.
function CalendarPicker({
  value,
  onSelect,
}: {
  /** Nilai tersimpan, mis. "Dec 15, 2026" (boleh kosong). */
  value: string
  onSelect: (formatted: string) => void
}) {
  const initial = value ? new Date(value) : null
  const valid = initial && !Number.isNaN(+initial) ? initial : new Date()

  const [month, setMonth] = useState(valid.getMonth())
  const [year, setYear] = useState(valid.getFullYear())
  const [day, setDay] = useState(valid.getDate())

  const firstDayOffset = (new Date(year, month, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const daysInPrevMonth = new Date(year, month, 0).getDate()

  const cells: { day: number; current: boolean }[] = []
  for (let i = firstDayOffset - 1; i >= 0; i--) {
    cells.push({ day: daysInPrevMonth - i, current: false })
  }
  for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, current: true })
  const remainder = cells.length % 7
  if (remainder !== 0) {
    for (let d = 1; d <= 7 - remainder; d++) cells.push({ day: d, current: false })
  }

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1)
    setMonth(next.getMonth())
    setYear(next.getFullYear())
  }

  return (
    <div className="w-64">
      <div className="flex items-center justify-between mb-2.5 gap-1">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition cursor-pointer"
          aria-label="Bulan sebelumnya"
        >
          <ChevronLeft size={15} />
        </button>

        <div className="flex items-center gap-1.5">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            aria-label="Bulan"
            className="bg-[#282a32] text-xs font-semibold text-neutral-200 border border-neutral-700 rounded px-1.5 py-1 outline-none cursor-pointer hover:border-neutral-500 transition"
          >
            {MONTH_NAMES.map((name, idx) => (
              <option key={name} value={idx}>
                {name}
              </option>
            ))}
          </select>
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="Tahun"
            className="bg-[#282a32] text-xs font-semibold text-neutral-200 border border-neutral-700 rounded px-1.5 py-1 outline-none cursor-pointer hover:border-neutral-500 transition"
          >
            {Array.from({ length: 9 }, (_, i) => new Date().getFullYear() - 3 + i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition cursor-pointer"
          aria-label="Bulan berikutnya"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-[10px] font-bold text-neutral-500 mb-1.5">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {cells.map((cell, idx) => {
          const isSelected = cell.current && cell.day === day
          return (
            <button
              key={`${cell.current ? 'c' : 'p'}-${cell.day}-${idx}`}
              type="button"
              disabled={!cell.current}
              onClick={() => setDay(cell.day)}
              className={`h-7 rounded-md text-xs font-medium transition flex items-center justify-center ${
                !cell.current
                  ? 'text-neutral-600 cursor-not-allowed'
                  : isSelected
                    ? 'bg-blue-600 text-white font-bold shadow'
                    : 'text-neutral-300 hover:bg-[#282a32] hover:text-white cursor-pointer'
              }`}
            >
              {cell.day}
            </button>
          )
        })}
      </div>

      <div className="mt-2.5 pt-2 border-t border-neutral-800 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => {
            const now = new Date()
            setDay(now.getDate())
            setMonth(now.getMonth())
            setYear(now.getFullYear())
          }}
          className="text-[11px] text-neutral-400 hover:text-white px-2 py-1 rounded hover:bg-neutral-800 transition cursor-pointer"
        >
          Hari ini
        </button>
        <button
          type="button"
          onClick={() =>
            onSelect(`${SHORT_MONTHS[month]} ${String(day).padStart(2, '0')}, ${year}`)
          }
          className="h-6 px-3 bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold rounded shadow transition cursor-pointer"
        >
          Pilih
        </button>
      </div>
    </div>
  )
}

export interface TaskItem {
  id: string
  title: string
  hasChevron?: boolean
  description?: string
  personAvatars: string[]
  personNames?: string[]
  status: TaskStatus
  date: string
  checked: boolean
  priority?: string | null
  expanded?: boolean
  subtasks?: {
    id: string
    text: string
    done: boolean
    parentId?: string | null
    assigneeId?: string | null
    statusId?: string | null
    date?: string | null
    priority?: string | null
  }[]
  attachments?: {
    id: string
    name: string
    owner?: string
    avatar?: string
    storagePath?: string | null
    /** Tautan (mis. Google Drive) bila lampiran bukan berkas unggahan. */
    url?: string | null
  }[]
  comments?: {
    id: string
    author: string
    text: string
    time: string
    avatar?: string
    likes?: number
    reactions?: number
    replies?: { id: string; author: string; text: string; time: string; avatar?: string }[]
  }[]
}

export interface TaskGroup {
  id: string
  title: string
  color: string
  collapsed: boolean
  dateRange: string
  items: TaskItem[]
}

// ======================== DOC BLOCK INTERFACES ========================
export type TextStyleType = 'normal' | 'h1' | 'h2' | 'h3' | 'quote'
export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'quote'
  | 'bullet-list'
  | 'numbered-list'
  | 'checklist'
  | 'file'
  | 'image'
  | 'divider'

export interface ListItem {
  id: string
  text: string
  checked?: boolean
}

export interface DocBlock {
  id: string
  type: BlockType
  content: string
  items?: ListItem[]
  fileData?: {
    name: string
    size: string
    icon: string
    /** Path berkas di Supabase Storage (bucket project-docs). */
    path?: string
  }
  imageUrl?: string
  align?: 'left' | 'center' | 'right' | 'justify'
  styles?: {
    bold?: boolean
    italic?: boolean
    underline?: boolean
    strikethrough?: boolean
    color?: string
    bg?: string
  }
}

export interface Member {
  id: string
  name: string
  role: string
  avatar: string
}

// ======================== AVATAR & PENUGASAN ANGGOTA ========================
// Sebelumnya semua anggota yang belum mengunggah foto memakai satu gambar
// placeholder yang sama, sehingga mengganti penanggung jawab tugas tidak
// terlihat berubah sama sekali. Sekarang setiap anggota tanpa foto ditampilkan
// dengan inisial + warna tetap yang berbeda per nama.

const AVATAR_PALETTE = [
  'bg-blue-600',
  'bg-emerald-600',
  'bg-amber-600',
  'bg-rose-600',
  'bg-violet-600',
  'bg-cyan-600',
  'bg-orange-600',
  'bg-teal-600',
]

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function colorOf(name: string): string {
  let sum = 0
  for (let i = 0; i < name.length; i++) sum = (sum + name.charCodeAt(i)) % 9973
  return AVATAR_PALETTE[sum % AVATAR_PALETTE.length]
}

export function PersonAvatar({
  name,
  avatar,
  size = 24,
  className = '',
}: {
  name: string
  avatar?: string | null
  size?: number
  className?: string
}) {
  if (avatar) {
    return (
      <Image
        src={avatar}
        alt={name}
        width={size}
        height={size}
        title={name}
        className={`rounded-full object-cover shrink-0 ${className}`}
        style={{ width: size, height: size }}
      />
    )
  }
  return (
    <span
      aria-label={name}
      title={name}
      className={`rounded-full inline-flex items-center justify-center shrink-0 font-semibold text-white leading-none ${colorOf(
        name,
      )} ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.42)) }}
    >
      {initialsOf(name)}
    </span>
  )
}

// Menu pemilihan penanggung jawab. Dirender lewat portal ke <body> supaya tidak
// terpotong oleh container ber-overflow (tabel Main Table) atau modal detail.
function AssigneeMenu({
  members,
  assignedNames,
  onPick,
  onClear,
  anchor,
  onClose,
}: {
  members: Member[]
  assignedNames: string[]
  onPick: (member: Member) => void
  onClear: () => void
  /** Posisi & ukuran elemen pemicu (bukan titik), agar menu bisa dibuka ke atas. */
  anchor: { top: number; left: number; width: number; height: number }
  onClose: () => void
}) {
  const width = 250
  const estimatedHeight = 72 + members.length * 34

  const viewportWidth = typeof window === 'undefined' ? 1280 : window.innerWidth
  const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight
  const left = Math.max(8, Math.min(anchor.left + anchor.width / 2 - width / 2, viewportWidth - width - 8))

  const spaceBelow = viewportHeight - (anchor.top + anchor.height) - 8
  const spaceAbove = anchor.top - 8
  const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
  const available = Math.max(140, openUp ? spaceAbove : spaceBelow)
  const maxHeight = Math.min(available, estimatedHeight + 8, viewportHeight - 16)
  const top = openUp
    ? Math.max(8, anchor.top - 6 - Math.min(estimatedHeight, maxHeight))
    : anchor.top + anchor.height + 6

  if (typeof document === 'undefined') return null

  return createPortal(
    <>
      <div className="fixed inset-0 z-[140]" onClick={onClose} />
      <div
        className="fixed z-[141] bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-2 animate-in fade-in zoom-in-95 duration-100 text-left"
        style={{ width, left, top, maxHeight }}
        role="menu"
        aria-label="Pilih penanggung jawab"
      >
        <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80 mb-1">
          Penanggung Jawab
        </div>
        <div className="space-y-1 overflow-y-auto" style={{ maxHeight: maxHeight - 44 }}>
          <button
            type="button"
            onClick={() => {
              onClear()
              onClose()
            }}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-neutral-400 hover:bg-neutral-800 transition cursor-pointer text-left"
          >
            <span className="w-5 h-5 rounded-full border border-dashed border-neutral-600 flex items-center justify-center shrink-0">
              <X size={10} />
            </span>
            Tanpa penanggung jawab
          </button>
          {members.map((m) => {
            const isAssigned = assignedNames.includes(m.name)
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  onPick(m)
                  onClose()
                }}
                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition cursor-pointer text-left ${
                  isAssigned ? 'bg-blue-600/15' : 'hover:bg-neutral-800'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <PersonAvatar name={m.name} avatar={m.avatar} size={20} />
                  <span className="text-neutral-200 text-xs truncate">{m.name}</span>
                </span>
                {isAssigned ? (
                  <Check size={12} className="text-blue-400 shrink-0" />
                ) : (
                  <span className="text-[10px] text-neutral-500 shrink-0">
                    {m.role === 'project_manager' ? 'PM' : 'Member'}
                  </span>
                )}
              </button>
            )
          })}
          {members.length === 0 && (
            <p className="px-2 py-2 text-[11px] text-neutral-500">
              Belum ada anggota. Tambahkan anggota lewat halaman Anggota Proyek.
            </p>
          )}
        </div>
      </div>
    </>,
    document.body,
  )
}

// ======================== POPOVER SEL TABEL ========================
// Popover untuk sel Main Table (status, tanggal, dsb). Dirender lewat portal ke
// <body> supaya:
//   1. tidak terpotong oleh container tabel ber-`overflow-x-auto`,
//   2. tidak tertimpa teks sel lain (sel bertetangga punya `position: relative`
//      sendiri, jadi popover biasa bisa tertimbun),
//   3. selalu berada di dalam batas layar dan membuka ke atas bila ruang bawah
//      tidak cukup.
function TablePopover({
  anchor,
  width = 208,
  estimatedHeight = 260,
  onClose,
  children,
  ariaLabel,
}: {
  anchor: { top: number; left: number; width: number; height: number }
  width?: number
  /** Perkiraan tinggi isi, dipakai untuk memutuskan membuka ke atas/bawah. */
  estimatedHeight?: number
  onClose: () => void
  children: React.ReactNode
  ariaLabel?: string
}) {
  const viewportWidth = typeof window === 'undefined' ? 1280 : window.innerWidth
  const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight
  const w = Math.min(width, viewportWidth - 16)
  const left = Math.max(8, Math.min(anchor.left + anchor.width / 2 - w / 2, viewportWidth - w - 8))

  const spaceBelow = viewportHeight - (anchor.top + anchor.height) - 8
  const spaceAbove = anchor.top - 8

  // Buka ke bawah bila cukup; kalau tidak, ke atas; kalau dua-duanya sempit,
  // pakai sisi yang lebih luas dan batasi tingginya.
  const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
  const available = Math.max(140, openUp ? spaceAbove : spaceBelow)
  const maxHeight = Math.min(available, estimatedHeight + 8, viewportHeight - 16)
  const top = openUp
    ? Math.max(8, anchor.top - 6 - Math.min(estimatedHeight, maxHeight))
    : anchor.top + anchor.height + 6

  if (typeof document === 'undefined') return null

  return createPortal(
    <>
      <div className="fixed inset-0 z-[140]" onClick={onClose} />
      <div
        className="fixed z-[141] bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-2 animate-in fade-in zoom-in-95 duration-100 text-left overflow-y-auto"
        style={{ top, left, width: w, maxHeight }}
        role="menu"
        aria-label={ariaLabel}
      >
        {children}
      </div>
    </>,
    document.body,
  )
}

// ======================== CUSTOM VIEW: GANTT & CHART ========================
// Satu tab berisi ringkasan distribusi status (Chart) dan timeline pengerjaan
// (Gantt) dengan daftar tugas di sisi kiri, mengikuti tata letak pada laporan:
// kolom nomor, Task Name, WBS, Planned Start, Planned Finish, lalu batang waktu.
interface CustomView {
  id: string
  name: string
  type: 'timeline'
}

const DAY_MS = 86_400_000
const DAY_WIDTH = 32

function startOfDay(value: string | null | undefined): number | null {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function hexOf(color: string | null | undefined, fallback = '#6c7ff5'): string {
  return color?.match(/#[0-9a-fA-F]{6}/)?.[0] ?? fallback
}

function shortDate(ts: number | null): string {
  if (ts === null) return '—'
  return new Date(ts).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  })
}

function GanttChartView({
  groups,
  statusList,
}: {
  groups: TaskGroup[]
  statusList: StatusDef[]
}) {
  type Row = {
    kind: 'group' | 'task'
    id: string
    title: string
    wbs: string
    color: string
    start: number | null
    end: number | null
    status?: string
    assignee?: string | null
    progress: number
    done: number
    total: number
  }

  const rows: Row[] = []
  let grandDone = 0
  let grandTotal = 0

  groups.forEach((group, gi) => {
    const groupColor = hexOf(group.color)
    const taskRows: Row[] = group.items.map((task, ti) => {
      const start = startOfDay(task.date)
      // Tanpa tanggal selesai terpisah, tugas dianggap berlangsung satu hari.
      const end = start
      const subs = task.subtasks ?? []
      const done = subs.length
        ? subs.filter((s) => s.done).length
        : task.checked
          ? 1
          : 0
      const total = subs.length || 1
      const statusDef = statusList.find((s) => s.label === task.status)
      return {
        kind: 'task',
        id: task.id,
        title: task.title,
        wbs: `${gi + 1}.${ti + 1}`,
        color: statusDef?.colorCode ?? '#64748b',
        start,
        end,
        status: task.status,
        assignee: task.personNames?.[0] ?? null,
        progress: total ? done / total : 0,
        done,
        total,
      }
    })

    const starts = taskRows.map((t) => t.start).filter((v): v is number => v !== null)
    const ends = taskRows.map((t) => t.end).filter((v): v is number => v !== null)
    const gDone = taskRows.reduce((a, t) => a + t.done, 0)
    const gTotal = taskRows.reduce((a, t) => a + t.total, 0)
    grandDone += gDone
    grandTotal += gTotal

    rows.push({
      kind: 'group',
      id: group.id,
      title: group.title,
      wbs: String(gi + 1),
      color: groupColor,
      start: starts.length ? Math.min(...starts) : null,
      end: ends.length ? Math.max(...ends) : null,
      progress: gTotal ? gDone / gTotal : 0,
      done: gDone,
      total: gTotal,
    })
    rows.push(...taskRows)
  })

  const allTasks = groups.flatMap((g) => g.items)
  if (allTasks.length === 0) {
    return (
      <p className="text-sm text-neutral-500 py-10 text-center">
        Belum ada tugas untuk ditampilkan.
      </p>
    )
  }

  // Rentang tanggal: dari tanggal paling awal sampai paling akhir, lalu diberi
  // ruang sebelum dan sesudah agar batang tidak menempel di tepi.
  const stamps = rows
    .flatMap((r) => [r.start, r.end])
    .filter((v): v is number => v !== null)
  const today = startOfDay(localISODate(new Date())) as number

  const rawMin = stamps.length ? Math.min(...stamps, today) : today
  const rawMax = stamps.length ? Math.max(...stamps, today) : today
  const first = new Date(rawMin)
  // Mulai dari hari Senin agar kolom mingguan rapi.
  first.setDate(first.getDate() - ((first.getDay() + 6) % 7) - 2)
  const last = new Date(rawMax)
  last.setDate(last.getDate() + 9)

  const totalDays = Math.round((last.getTime() - first.getTime()) / DAY_MS) + 1
  const days = Array.from(
    { length: totalDays },
    (_, i) => new Date(first.getTime() + i * DAY_MS),
  )

  // Header bulan: setiap bulan menjadi satu sel selebar jumlah harinya.
  const months: { label: string; span: number }[] = []
  for (const d of days) {
    const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    const prev = months[months.length - 1]
    if (prev && prev.label === label) prev.span += 1
    else months.push({ label, span: 1 })
  }

  const offsetOf = (ts: number) => Math.round((ts - first.getTime()) / DAY_MS) * DAY_WIDTH
  const widthOf = (start: number, end: number) =>
    Math.max(1, Math.round((end - start) / DAY_MS) + 1) * DAY_WIDTH
  const todayLeft = offsetOf(today) + DAY_WIDTH / 2

  const total = allTasks.length
  const overallPct = grandTotal ? Math.round((grandDone / grandTotal) * 100) : 0

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-5">
      {/* ---------- Chart: distribusi jumlah tugas per status ---------- */}
      <section className="rounded-xl border border-neutral-800/80 bg-[#191a1e] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-white">
            Distribusi Status
            <span className="ml-2 text-xs font-normal text-neutral-500">
              {total} tugas
            </span>
          </h3>
          <span className="text-xs text-neutral-400">
            Progres keseluruhan <span className="font-semibold text-white">{overallPct}%</span>
          </span>
        </div>

        <div className="flex h-3 w-full overflow-hidden rounded-full bg-neutral-800">
          {statusList.map((s) => {
            const count = allTasks.filter((t) => t.status === s.label).length
            const pct = total ? (count / total) * 100 : 0
            if (count === 0) return null
            return (
              <div
                key={s.id}
                style={{ width: `${pct}%`, backgroundColor: s.colorCode }}
                title={`${s.label}: ${count} tugas (${Math.round(pct)}%)`}
              />
            )
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {statusList.map((s) => {
            const count = allTasks.filter((t) => t.status === s.label).length
            const pct = total ? Math.round((count / total) * 100) : 0
            return (
              <span key={s.id} className="inline-flex items-center gap-1.5 text-[11px] text-neutral-300">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: s.colorCode }}
                />
                {s.label}
                <span className="text-neutral-500">
                  {count} ({pct}%)
                </span>
              </span>
            )
          })}
        </div>
      </section>

      {/* ---------- Gantt: daftar tugas + batang waktu ---------- */}
      <section className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141517]">
        {/* Kiri: kolom informasi tugas (tidak ikut digulir horizontal) */}
        <div className="w-[440px] shrink-0 border-r border-neutral-800/80">
          <div className="flex h-14 items-end border-b border-neutral-800/80 bg-[#191a1e] text-[10px] font-bold uppercase tracking-wider text-neutral-500">
            <div className="w-10 shrink-0 px-2 pb-2 text-center">#</div>
            <div className="min-w-0 flex-1 px-3 pb-2">Task Name</div>
            <div className="w-14 shrink-0 px-2 pb-2 text-center">WBS</div>
            <div className="w-[84px] shrink-0 px-2 pb-2 text-center">Start</div>
            <div className="w-[84px] shrink-0 px-2 pb-2 text-center">Finish</div>
          </div>
          <div>
            {rows.map((r) => (
              <div
                key={`l-${r.kind}-${r.id}`}
                className={`flex h-9 items-center border-b border-neutral-800/60 text-xs ${
                  r.kind === 'group' ? 'bg-[#1b1c20] font-semibold' : 'hover:bg-white/[0.02]'
                }`}
              >
                <div className="w-10 shrink-0 px-2 text-center text-[10px] text-neutral-600">
                  {r.kind === 'group' ? '' : r.wbs}
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-2 px-3">
                  {r.kind === 'group' ? (
                    <>
                      <span
                        className="inline-block h-2 w-2 shrink-0 rounded-sm"
                        style={{ backgroundColor: r.color }}
                      />
                      <span className="truncate text-neutral-100">{r.title}</span>
                      <span className="shrink-0 text-[10px] font-normal text-neutral-500">
                        {Math.round(r.progress * 100)}%
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      <span className="truncate text-neutral-300" title={r.title}>
                        {r.title}
                      </span>
                    </>
                  )}
                </div>
                <div className="w-14 shrink-0 px-2 text-center text-[10px] text-neutral-500">
                  {r.wbs}
                </div>
                <div className="w-[84px] shrink-0 px-2 text-center text-[10px] text-neutral-400">
                  {shortDate(r.start)}
                </div>
                <div className="w-[84px] shrink-0 px-2 text-center text-[10px] text-neutral-400">
                  {shortDate(r.end)}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Kanan: timeline (dapat digulir horizontal) */}
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div style={{ width: totalDays * DAY_WIDTH }}>
            {/* Header: bulan + hari */}
            <div className="flex h-7 border-b border-neutral-800/80 bg-[#191a1e]">
              {months.map((m) => (
                <div
                  key={`${m.label}-${m.span}`}
                  className="shrink-0 border-r border-neutral-800/60 px-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-400 flex items-center"
                  style={{ width: m.span * DAY_WIDTH }}
                >
                  <span className="truncate">{m.label}</span>
                </div>
              ))}
            </div>
            <div className="flex h-7 border-b border-neutral-800/80 bg-[#191a1e]">
              {days.map((d) => {
                const weekend = d.getDay() === 0 || d.getDay() === 6
                const isToday = d.getTime() === today
                return (
                  <div
                    key={d.toISOString()}
                    className={`shrink-0 border-r border-neutral-800/40 text-center leading-tight ${
                      weekend ? 'bg-neutral-900/60' : ''
                    }`}
                    style={{ width: DAY_WIDTH }}
                  >
                    <div className="text-[9px] text-neutral-500">
                      {d.toLocaleDateString('en-US', { weekday: 'narrow' })}
                    </div>
                    <div
                      className={`text-[10px] ${
                        isToday ? 'font-bold text-blue-400' : 'text-neutral-400'
                      }`}
                    >
                      {d.getDate()}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Baris timeline */}
            <div className="relative">
              {/* Latar kolom (garis hari & akhir pekan) */}
              <div className="pointer-events-none absolute inset-0 flex">
                {days.map((d) => {
                  const weekend = d.getDay() === 0 || d.getDay() === 6
                  return (
                    <div
                      key={`bg-${d.toISOString()}`}
                      className={`h-full shrink-0 border-r border-neutral-800/30 ${
                        weekend ? 'bg-neutral-900/40' : ''
                      }`}
                      style={{ width: DAY_WIDTH }}
                    />
                  )
                })}
              </div>

              {/* Garis "hari ini" */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-blue-500/60"
                style={{ left: todayLeft }}
              />

              {rows.map((r) => (
                <div
                  key={`t-${r.kind}-${r.id}`}
                  className={`relative h-9 border-b border-neutral-800/60 ${
                    r.kind === 'group' ? 'bg-[#1b1c20]/70' : ''
                  }`}
                >
                  {r.start !== null && r.end !== null && (
                    <>
                      <div
                        className="absolute top-1/2 -translate-y-1/2 overflow-hidden rounded"
                        style={{
                          left: offsetOf(r.start),
                          width: widthOf(r.start, r.end),
                          height: r.kind === 'group' ? 8 : 20,
                          backgroundColor: `${r.color}33`,
                          border: `1px solid ${r.color}80`,
                        }}
                        title={`${r.title} • ${Math.round(r.progress * 100)}%`}
                      >
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.round(r.progress * 100)}%`,
                            backgroundColor: r.color,
                          }}
                        />
                      </div>

                      {/* Label di kanan batang */}
                      <div
                        className="pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap pl-2 text-[10px] text-neutral-300"
                        style={{
                          left: offsetOf(r.start) + widthOf(r.start, r.end),
                        }}
                      >
                        {r.kind === 'group' ? (
                          <>
                            {r.title}{' '}
                            <span className="text-neutral-500">
                              {Math.round(r.progress * 100)}%
                            </span>
                          </>
                        ) : (
                          <>
                            {Math.round(r.progress * 100)}%{' '}
                            {r.assignee && <span className="text-neutral-500">{r.assignee}</span>}
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

// ======================== KANBAN VIEW ========================
// Papan Kanban 4 kolom (To Do / In Progress / Review / Done) dengan drag & drop
// native HTML5. Perpindahan kolom langsung disimpan lewat `onMove` (status_id).
function KanbanView({
  groups,
  statusList,
  onMove,
  onOpen,
  onAdd,
  canAdd = true,
}: {
  groups: TaskGroup[]
  statusList: StatusDef[]
  onMove: (groupId: string, taskId: string, statusLabel: string) => void
  onOpen: (groupId: string, taskId: string) => void
  onAdd: (statusLabel: string) => void
  /** Hanya Project Manager yang boleh menambah tugas (UC-03). */
  canAdd?: boolean
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overColumn, setOverColumn] = useState<string | null>(null)

  const tasks = groups.flatMap((g) =>
    g.items.map((task) => ({ task, groupId: g.id, groupTitle: g.title })),
  )

  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {statusList.map((status) => {
        const items = tasks.filter((t) => t.task.status === status.label)
        const isOver = overColumn === status.label
        return (
          <div
            key={status.id}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setOverColumn(status.label)
            }}
            onDragLeave={() => setOverColumn((c) => (c === status.label ? null : c))}
            onDrop={(e) => {
              e.preventDefault()
              const id = e.dataTransfer.getData('text/plain') || draggingId
              const found = tasks.find((t) => t.task.id === id)
              if (found) onMove(found.groupId, found.task.id, status.label)
              setDraggingId(null)
              setOverColumn(null)
            }}
            className={`w-72 shrink-0 rounded-xl border bg-[#191a1e] flex flex-col transition-colors ${
              isOver ? 'border-blue-500/70 bg-[#1c2130]' : 'border-neutral-800/80'
            }`}
          >
            <header className="flex items-center gap-2 px-3 py-2.5 border-b border-neutral-800/80">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: status.colorCode }}
              />
              <span className="text-xs font-semibold text-neutral-200">{status.label}</span>
              <span className="ml-auto text-[11px] text-neutral-500">{items.length}</span>
            </header>

            <div className="flex-1 p-2 space-y-2 min-h-[140px]">
              {items.map(({ task, groupId, groupTitle }) => (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', task.id)
                    e.dataTransfer.effectAllowed = 'move'
                    setDraggingId(task.id)
                  }}
                  onDragEnd={() => {
                    setDraggingId(null)
                    setOverColumn(null)
                  }}
                  onClick={() => onOpen(groupId, task.id)}
                  className={`rounded-lg border border-neutral-800 bg-[#141517] p-3 cursor-grab active:cursor-grabbing hover:border-blue-500/40 transition ${
                    draggingId === task.id ? 'opacity-50' : ''
                  }`}
                >
                  <p className="text-xs font-medium text-white leading-snug break-words">
                    {task.title}
                  </p>
                  <p className="mt-1 text-[10px] text-neutral-500 truncate">{groupTitle}</p>
                  <div className="mt-2 flex items-center gap-2 text-[10px] text-neutral-400">
                    {task.priority && (
                      <Flag
                        size={11}
                        fill="currentColor"
                        className={PRIORITY_FLAG[task.priority] ?? 'text-neutral-600'}
                      />
                    )}
                    {task.date && (
                      <span className="flex items-center gap-1">
                        <CalendarDays size={11} />
                        {task.date}
                      </span>
                    )}
                    {task.personNames?.[0] && (
                      <PersonAvatar
                        name={task.personNames[0]}
                        avatar={task.personAvatars?.[0]}
                        size={20}
                        className="ml-auto border border-neutral-700"
                      />
                    )}
                  </div>
                </div>
              ))}

              {canAdd && (
                <button
                  type="button"
                  onClick={() => onAdd(status.label)}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-700/80 py-2 text-[11px] text-neutral-500 hover:text-white hover:border-neutral-600 transition cursor-pointer"
                >
                  <Plus size={12} strokeWidth={2.5} />
                  Add task
                </button>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ======================== CALENDAR VIEW COMPONENT ========================
interface CalendarViewProps {
  groups: TaskGroup[]
  statusList: StatusDef[]
  members: Member[]
  getContrastTextFn: (hex: string) => string
  onAddTask: (date: string) => void
}

function CalendarView({ groups, statusList, members, getContrastTextFn, onAddTask }: CalendarViewProps) {
  const today = new Date()
  const [currentMonth, setCurrentMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  )
  const [hoveredEvent, setHoveredEvent] = useState<{ task: TaskItem; groupTitle: string; rect?: DOMRect } | null>(null)
  const [clickedDay, setClickedDay] = useState<number | null>(null)

  // Toolbar filter/sort state
  const [query, setQuery] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [personFilter, setPersonFilter] = useState('all')
  const [showPersonMenu, setShowPersonMenu] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')
  const [showStatusMenu, setShowStatusMenu] = useState(false)
  const [sortOption, setSortOption] = useState<'none' | 'name-asc' | 'date-asc'>('none')
  const [showSortMenu, setShowSortMenu] = useState(false)
  const [mode, setMode] = useState<'month' | 'agenda'>('month')
  const [showModeMenu, setShowModeMenu] = useState(false)

  const year = currentMonth.getFullYear()
  const month = currentMonth.getMonth()

  const rawMonthName = currentMonth.toLocaleString('id-ID', { month: 'long', year: 'numeric' })
  const monthName = rawMonthName.charAt(0).toUpperCase() + rawMonthName.slice(1)

  // Monday-first calculation (0 = Mon, ..., 6 = Sun)
  const firstDay = new Date(year, month, 1).getDay() // 0=Sun, 1=Mon, ..., 6=Sat
  const firstDayOffset = (firstDay + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const daysInPrevMonth = new Date(year, month, 0).getDate()

  // All tasks flattened with group info, then filtered + sorted per toolbar
  const allTasks = groups
    .flatMap((g) => g.items.map((item) => ({ task: item, groupTitle: g.title, groupColor: g.color })))
    .filter(({ task }) => {
      if (query && !task.title.toLowerCase().includes(query.toLowerCase())) return false
      if (personFilter !== 'all' && !(task.personNames || []).includes(personFilter)) return false
      if (statusFilter !== 'all' && task.status !== statusFilter) return false
      return true
    })
    .sort((a, b) => {
      if (sortOption === 'name-asc') return a.task.title.localeCompare(b.task.title)
      if (sortOption === 'date-asc')
        return new Date(a.task.date).getTime() - new Date(b.task.date).getTime()
      return 0
    })

  // Parse task date → match to calendar cell
  const getTasksForDay = (day: number): typeof allTasks => {
    return allTasks.filter((t) => {
      try {
        const d = new Date(t.task.date)
        return d.getMonth() === month && d.getDate() === day
      } catch {
        return false
      }
    })
  }

  const formatDateForModal = (day: number) => {
    const d = new Date(year, month, day)
    return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
  }

  const prevMonth = () => setCurrentMonth(new Date(year, month - 1, 1))
  const nextMonth = () => setCurrentMonth(new Date(year, month + 1, 1))
  const goToday = () => setCurrentMonth(new Date(today.getFullYear(), today.getMonth(), 1))

  const isToday = (day: number) =>
    day === today.getDate() && month === today.getMonth() && year === today.getFullYear()

  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

  // Build calendar grid cells
  const cells: { day: number; current: boolean }[] = []
  for (let i = firstDayOffset - 1; i >= 0; i--) {
    cells.push({ day: daysInPrevMonth - i, current: false })
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, current: true })
  }
  const remainder = cells.length % 7
  if (remainder !== 0) {
    for (let d = 1; d <= 7 - remainder; d++) {
      cells.push({ day: d, current: false })
    }
  }

  const statusDef = (label: string) =>
    statusList.find((s) => s.label === label) || { colorCode: '#64748b', label }

  return (
    <div className="flex-1 flex flex-col select-none">
      {/* Top Toolbar matching screenshot */}
      <div className="flex items-center justify-between mb-4">
        {/* Left Toolbar */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onAddTask(formatDateForModal(today.getDate()))}
            className="h-8 px-3 text-xs font-semibold text-white bg-[#0073ea] hover:bg-blue-600 rounded-md transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <span>New item</span>
            <ChevronDown size={13} />
          </button>
          <button
            type="button"
            onClick={() => setShowSearch((v) => !v)}
            className={`h-8 px-2.5 text-xs rounded-md transition flex items-center gap-1.5 cursor-pointer ${
              showSearch || query
                ? 'text-white bg-neutral-800'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
            }`}
          >
            <Search size={14} />
            <span>Search</span>
          </button>
          {showSearch && (
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari tugas..."
              className="h-8 px-2.5 w-40 bg-[#191a1e] border border-neutral-700 rounded-md text-xs text-white placeholder:text-neutral-500 outline-none focus:border-blue-500"
            />
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowPersonMenu((v) => !v)
                setShowStatusMenu(false)
                setShowSortMenu(false)
                setShowModeMenu(false)
              }}
              className={`h-8 px-2.5 text-xs rounded-md transition flex items-center gap-1.5 cursor-pointer ${
                personFilter !== 'all'
                  ? 'text-white bg-neutral-800'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
              }`}
            >
              <UserIcon size={14} />
              <span>{personFilter === 'all' ? 'Person' : personFilter}</span>
            </button>
            {showPersonMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowPersonMenu(false)} />
                <div className="absolute left-0 top-full mt-1 w-48 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30 max-h-60 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => { setPersonFilter('all'); setShowPersonMenu(false) }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                  >
                    Semua orang
                  </button>
                  {members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => { setPersonFilter(m.name); setShowPersonMenu(false) }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                        personFilter === m.name
                          ? 'bg-blue-600/15 text-blue-400 font-semibold'
                          : 'text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowStatusMenu((v) => !v)
                setShowPersonMenu(false)
                setShowSortMenu(false)
                setShowModeMenu(false)
              }}
              className={`h-8 px-2.5 text-xs rounded-md transition flex items-center gap-1.5 cursor-pointer ${
                statusFilter !== 'all'
                  ? 'text-white bg-neutral-800'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
              }`}
            >
              <Filter size={14} />
              <span>{statusFilter === 'all' ? 'Filter' : statusFilter}</span>
              <ChevronDown size={12} />
            </button>
            {showStatusMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowStatusMenu(false)} />
                <div className="absolute left-0 top-full mt-1 w-48 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30">
                  <button
                    type="button"
                    onClick={() => { setStatusFilter('all'); setShowStatusMenu(false) }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                  >
                    Semua status
                  </button>
                  {statusList.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => { setStatusFilter(s.label); setShowStatusMenu(false) }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                        statusFilter === s.label
                          ? 'bg-blue-600/15 text-blue-400 font-semibold'
                          : 'text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowSortMenu((v) => !v)
                setShowPersonMenu(false)
                setShowStatusMenu(false)
                setShowModeMenu(false)
              }}
              className={`h-8 px-2.5 text-xs rounded-md transition flex items-center gap-1.5 cursor-pointer ${
                sortOption !== 'none'
                  ? 'text-white bg-neutral-800'
                  : 'text-neutral-400 hover:text-white hover:bg-neutral-800/60'
              }`}
            >
              <ArrowUpDown size={14} />
              <span>Sort</span>
            </button>
            {showSortMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowSortMenu(false)} />
                <div className="absolute left-0 top-full mt-1 w-44 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30">
                  {([
                    { v: 'none', label: 'Default' },
                    { v: 'name-asc', label: 'Nama (A-Z)' },
                    { v: 'date-asc', label: 'Tanggal (terdekat)' },
                  ] as const).map((o) => (
                    <button
                      key={o.v}
                      type="button"
                      onClick={() => { setSortOption(o.v); setShowSortMenu(false) }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                        sortOption === o.v
                          ? 'bg-blue-600/15 text-blue-400 font-semibold'
                          : 'text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Navigation */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goToday}
            className="h-8 px-3 text-xs font-medium text-neutral-300 border border-neutral-700/80 bg-neutral-800/20 hover:bg-neutral-800 rounded-md transition cursor-pointer"
          >
            Today
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800/60 rounded-md transition cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800/60 rounded-md transition cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <span className="text-xs font-semibold text-neutral-200 min-w-[70px] text-center">
            {monthName}
          </span>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowModeMenu((v) => !v)
                setShowPersonMenu(false)
                setShowStatusMenu(false)
                setShowSortMenu(false)
              }}
              className="h-8 px-2.5 text-xs font-medium text-neutral-300 border border-neutral-700/80 bg-neutral-800/20 hover:bg-neutral-800 rounded-md transition flex items-center gap-1 cursor-pointer"
            >
              <span>{mode === 'month' ? 'Month' : 'Agenda'}</span>
              <ChevronDown size={12} />
            </button>
            {showModeMenu && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowModeMenu(false)} />
                <div className="absolute right-0 top-full mt-1 w-32 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30">
                  {(['month', 'agenda'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => { setMode(m); setShowModeMenu(false) }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs capitalize transition cursor-pointer ${
                        mode === m
                          ? 'bg-blue-600/15 text-blue-400 font-semibold'
                          : 'text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Day Headers (Mon - Sun) */}
      {mode === 'month' && (
      <>
      <div className="grid grid-cols-7 border-t border-l border-r border-neutral-800/80">
        {DAYS.map((d) => (
          <div
            key={d}
            className="py-2 text-center text-xs font-normal text-neutral-400 bg-[#16171a] border-r border-neutral-800/80 last:border-r-0"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Calendar Grid */}
      <div className="grid grid-cols-7 border-l border-t border-neutral-800/80 flex-1">
        {cells.map((cell, idx) => {
          const tasks = cell.current ? getTasksForDay(cell.day) : []
          const isTodayCell = isToday(cell.day) && cell.current

          return (
            <div
              key={idx}
              className={`min-h-[110px] p-2 border-r border-b border-neutral-800/80 flex flex-col justify-between transition-colors duration-150 cursor-pointer group relative ${
                !cell.current
                  ? 'bg-[#141518]/70 text-neutral-600'
                  : 'bg-[#1a1b1f] hover:bg-[#383a42]'
              }`}
              onClick={() => {
                if (!cell.current) return
                onAddTask(formatDateForModal(cell.day))
              }}
            >
              {/* Day Number (Top Right) */}
              <div className="flex justify-end relative z-20 pointer-events-none">
                {isTodayCell ? (
                  <span className="bg-blue-600 text-white font-semibold text-xs px-1.5 py-0.5 rounded-sm flex items-center justify-center min-w-[20px] text-center">
                    {String(cell.day).padStart(2, '0')}
                  </span>
                ) : (
                  <span
                    className={`text-xs font-normal ${
                      cell.current ? 'text-neutral-400 group-hover:text-neutral-300' : 'text-neutral-600'
                    }`}
                  >
                    {String(cell.day).padStart(2, '0')}
                  </span>
                )}
              </div>

              {/* Centered + Add text on Hover */}
              {cell.current && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 z-10">
                  <span className="text-xs text-neutral-300 font-normal select-none">
                    + Add
                  </span>
                </div>
              )}

              {/* Task Pills */}
              <div className="space-y-1 relative z-20 mt-auto">
                {tasks.slice(0, 2).map(({ task, groupTitle }) => {
                  const sd = statusDef(task.status)
                  const displayTitle = task.title ? task.title.charAt(0).toUpperCase() + task.title.slice(1) : ''
                  return (
                    <div
                      key={task.id}
                      onClick={(e) => {
                        e.stopPropagation()
                        setClickedDay(cell.day)
                      }}
                      onMouseEnter={(e) => {
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                        setHoveredEvent({ task, groupTitle, rect })
                      }}
                      onMouseLeave={() => setHoveredEvent(null)}
                      className="w-full py-1 px-3 rounded-full text-xs font-medium text-white text-center truncate cursor-pointer shadow-sm hover:brightness-110 transition"
                      style={{
                        backgroundColor: sd.colorCode || '#ea384c',
                      }}
                      title={task.title}
                    >
                      {displayTitle}
                    </div>
                  )
                })}
                {tasks.length > 2 && (
                  <div className="text-[10px] text-neutral-400 pl-1 font-medium">+{tasks.length - 2} more</div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      </>
      )}

      {/* Agenda mode */}
      {mode === 'agenda' && (
        <div className="border border-neutral-800/80 rounded-lg overflow-hidden">
          {allTasks.length === 0 ? (
            <p className="text-sm text-neutral-500 py-10 text-center">Tidak ada tugas.</p>
          ) : (
            allTasks.map(({ task, groupTitle }) => {
              const sd = statusDef(task.status)
              return (
                <div
                  key={task.id}
                  className="flex items-center gap-3 px-4 py-3 border-b border-neutral-800/60 hover:bg-white/[0.02] transition"
                >
                  <span className="w-1 h-8 rounded-full shrink-0" style={{ backgroundColor: sd.colorCode }} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{task.title}</p>
                    <p className="text-[11px] text-neutral-500">{groupTitle}</p>
                  </div>
                  <span className="text-xs text-neutral-400 whitespace-nowrap">{task.date}</span>
                  <span
                    className="px-2 py-0.5 rounded text-[10px] font-semibold shrink-0"
                    style={{ backgroundColor: sd.colorCode, color: getContrastTextFn(sd.colorCode) }}
                  >
                    {task.status}
                  </span>
                </div>
              )
            })
          )}
        </div>
      )}
      {clickedDay !== null && (() => {
        const dayTasks = getTasksForDay(clickedDay)
        return (
          <div className="mt-4 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl p-4 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <CalendarDays size={15} className="text-blue-400" />
                <span className="text-sm font-bold text-white">
                  {new Date(year, month, clickedDay).toLocaleDateString('en-US', {
                    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAddTask(formatDateForModal(clickedDay))}
                  className="h-7 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition cursor-pointer flex items-center gap-1.5"
                >
                  <Plus size={12} strokeWidth={2.5} />
                  Add Event
                </button>
                <button
                  type="button"
                  onClick={() => setClickedDay(null)}
                  className="p-1 text-neutral-400 hover:text-white rounded transition cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {dayTasks.length === 0 ? (
              <p className="text-xs text-neutral-500 italic">No tasks scheduled for this day. Click "Add Event" to create one.</p>
            ) : (
              <div className="space-y-2">
                {dayTasks.map(({ task, groupTitle }) => {
                  const sd = statusDef(task.status)
                  return (
                    <div
                      key={task.id}
                      className="flex items-center gap-3 p-2.5 rounded-xl bg-[#111214] border border-neutral-800 hover:border-neutral-700 transition"
                    >
                      <div
                        className="w-1 h-8 rounded-full shrink-0"
                        style={{ backgroundColor: sd.colorCode }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{task.title}</p>
                        <p className="text-[10px] text-neutral-500">{groupTitle}</p>
                      </div>
                      <span
                        className="px-2 py-0.5 rounded text-[10px] font-semibold shrink-0"
                        style={{
                          backgroundColor: sd.colorCode,
                          color: getContrastTextFn(sd.colorCode),
                        }}
                      >
                        {task.status}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })()}

      {/* Keterangan warna status */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-6 py-2">
        {statusList.map((s) => (
          <div key={s.id} className="flex items-center gap-2">
            <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: s.colorCode }} />
            <span className="text-xs text-neutral-300">{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// Textarea yang tingginya mengikuti isi, supaya dokumen terasa mengalir
// seperti aplikasi doc (bukan kotak terpisah per paragraf).
const newBlockId = () => `block-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

function DocTextarea({
  value,
  onChange,
  onKeyDown,
  className,
  placeholder,
  autoFocus,
  blockIndex,
}: {
  value: string
  onChange: (v: string) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  className?: string
  placeholder?: string
  autoFocus?: boolean
  blockIndex?: number
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  const resize = () => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }

  useEffect(resize, [value])

  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      autoFocus={autoFocus}
      data-block-index={blockIndex}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onInput={resize}
      placeholder={placeholder}
      className={`w-full bg-transparent resize-none border-none outline-none focus:ring-0 overflow-hidden ${className ?? ''}`}
    />
  )
}

export default function ProjectDetailPage() {
  const router = useRouter()
  const params = useParams()

  const rawScope = (params?.scope as string) || 'client'
  const rawCard = (params?.card as string) || 'aqua'

  const scopeTitle = rawScope.charAt(0).toUpperCase() + rawScope.slice(1).replace(/-/g, ' ')
  const cardTitle = rawCard.charAt(0).toUpperCase() + rawCard.slice(1).replace(/-/g, ' ')

  const [activeTab, setActiveTab] = useState<string>('Main Table')
  const [groups, setGroups] = useState<TaskGroup[]>([])
  const [activeNav, setActiveNav] = useState('Home')
  // Favorit: daftar project yang dibintangi pengguna. Sebelumnya tombol
  // "Favorites" di sidebar board langsung berpindah ke Home, sehingga terasa
  // seperti salah navigasi. Sekarang daftarnya dibuka di tempat (collapsible),
  // sama seperti di Home.
  const [favorites, setFavorites] = useState<{ id: string; name: string; scope: string | null }[]>([])
  const [showFavorites, setShowFavorites] = useState(true)
  const [favoriteBusy, setFavoriteBusy] = useState(false)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [selectedWorkspace, setSelectedWorkspace] = useState('')
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false)
  const [workspaceSearch, setWorkspaceSearch] = useState('')
  const [showAddWorkspaceModal, setShowAddWorkspaceModal] = useState(false)
  const [newWorkspaceName, setNewWorkspaceName] = useState('')
  // Pengelolaan workspace (buat baru) hanya untuk Project Manager.
  const [canManageWorkspace, setCanManageWorkspace] = useState(false)
  // Dropdown workspace di sidebar dirender lewat portal agar tidak terpotong
  // oleh `overflow-y-auto` milik sidebar (sidebar punya scroll sendiri).
  const workspaceTriggerRef = useRef<HTMLButtonElement>(null)
  const [workspaceAnchor, setWorkspaceAnchor] = useState<{ top: number; left: number } | null>(null)

  // Dropdown berposisi fixed; tutup saat sidebar/halaman di-scroll agar tidak
  // melayang di posisi yang salah.
  useEffect(() => {
    if (!showWorkspaceMenu) return
    const close = () => {
      setShowWorkspaceMenu(false)
      setWorkspaceAnchor(null)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [showWorkspaceMenu])
  const [members, setMembers] = useState<Member[]>([])
  // Gantt dan Chart digabung menjadi satu tab, sesuai Tabel 3.5 skenario 12
  // ("Pengguna membuka tab Gantt dan Chart"). Tab ini tetap, tidak perlu
  // ditambahkan manual.
  const [customViews] = useState<CustomView[]>([
    { id: 'view-timeline', name: 'Gantt & Chart', type: 'timeline' },
  ])

  // ======================== DYNAMIC STATUS LIST ========================
  const [statusList, setStatusList] = useState<StatusDef[]>(initialStatusList)

  // ======================== SUPABASE LOAD ========================
  const [projectId, setProjectId] = useState<string | null>(null)
  // Pengguna yang sedang login, dipakai untuk komentar & lampiran.
  const [me, setMe] = useState({ name: '', avatar: '' })
  const [loadingBoard, setLoadingBoard] = useState(true)
  const [boardError, setBoardError] = useState('')
  // Doc baru boleh diautopsave setelah isi aslinya selesai dimuat.
  const [docLoaded, setDocLoaded] = useState(false)
  // Nama & scope asli project (URL memakai slug, jadi perlu disimpan terpisah).
  const [projectMeta, setProjectMeta] = useState<{ name: string; scope: string | null } | null>(
    null,
  )
  // Naikkan untuk memuat ulang board setelah template diterapkan.
  const [reloadTick, setReloadTick] = useState(0)
  const [fillingTemplate, setFillingTemplate] = useState(false)
  // Kolom meta subtask (assignee/status/tenggat/prioritas) ada atau belum di DB.
  const [subtaskColumns, setSubtaskColumns] = useState<Set<string> | null>(null)

  // Tombol panah di header board. Dulu selalu `router.push('/home')`, sehingga
  // pengguna yang datang dari daftar project sebuah scope (modal Scope Of Work)
  // terlempar ke bagian atas beranda. Sekarang arah kembali ditentukan dari asal
  // navigasi (lihat handleBack).
  const cameFromBoardRef = useRef(false)
  const lastBoardPathRef = useRef<string | null>(null)
  const handleBack = () => {
    const here = typeof window === 'undefined' ? '' : window.location.pathname
    // 1. Board dibuka dengan mengeklik kartu project di modal Scope Of Work.
    //    Kembalikan ke Home dengan `?scope=` agar modal daftar project itu
    //    sudah terbuka pada render pertama (tanpa kedipan beranda).
    const origin = takeBoardOrigin()
    if (origin && origin.path === here) {
      router.push(homeScopeHref(origin.scope))
      return
    }
    // 2. Board ini dibuka tepat setelah board lain (mis. lewat panel
    //    notifikasi): kembali ke board sebelumnya.
    if (cameFromBoardRef.current) {
      router.back()
      return
    }
    // 3. Dibuka lewat tautan langsung / refresh: ke Home.
    router.push('/home')
  }

  // Peran pengguna pada project ini (F-13). Menentukan tombol mana yang tampil.
  const permissions = useProjectPermissions(projectId)
  const can = permissions

  // Muat board dari Supabase. Kalau project tidak ditemukan, tampilkan pesan —
  // bukan data contoh, supaya tidak ada informasi palsu di layar.
  useEffect(() => {
    let alive = true
    setLoadingBoard(true)
    setBoardError('')
    setDocLoaded(false)
    // Catat asal navigasi hanya saat path berubah (efek ini juga dijalankan
    // ulang saat board dimuat ulang), supaya status "dari board lain" tidak
    // hilang karena pencatatan kedua.
    if (typeof window !== 'undefined' && lastBoardPathRef.current !== window.location.pathname) {
      cameFromBoardRef.current = cameFromAnotherBoard(window.location.pathname)
      rememberBoardVisit(window.location.pathname)
      lastBoardPathRef.current = window.location.pathname
    }
    ;(async () => {
      const project = await findProject(rawScope, rawCard)
      if (!alive) return
      if (!project) {
        setBoardError('Project tidak ditemukan. Mungkin sudah dihapus atau tautannya salah.')
        setLoadingBoard(false)
        return
      }
      setProjectMeta({ name: project.name, scope: project.scope })
      recordRecentProject({
        scope: rawScope,
        card: rawCard,
        name: project.name,
        scopeTitle: project.scope ?? rawScope,
      })
      const board = await loadBoard(project.id)
      if (!alive) return

      ensureDefaultWorkspace()
        .then(() => listWorkspaces())
        .then((rows) => {
          if (!alive) return
          setWorkspaces(rows)
          setSelectedWorkspace((current) =>
            current && rows.some((w) => w.name === current) ? current : (rows[0]?.name ?? ''),
          )
        })
        .catch(() => {})
      getSessionProfile()
        .then((p) => {
          if (alive && p) setMe({ name: p.name, avatar: p.avatar_url ?? '' })
        })
        .catch(() => {})
      canCreateProject()
        .then((allowed) => {
          if (alive) setCanManageWorkspace(allowed)
        })
        .catch(() => {})
      listFavoriteProjects()
        .then((rows) => {
          if (alive) setFavorites(rows)
        })
        .catch(() => {})

      setProjectId(project.id)
      if (board.statuses.length) {
        setStatusList(
          board.statuses.map((s) => ({ id: s.id, label: s.label, colorCode: s.color_code })),
        )
      }
      if (board.members.length) {
        setMembers(
          board.members.map((m) => ({
            id: m.id,
            name: m.name,
            role: m.role,
            // String kosong = belum punya foto -> PersonAvatar menampilkan inisial.
            avatar: m.avatar_url || '',
          })),
        )
      }
      if (board.groups.length) {
        setGroups(
          board.groups.map((g) => ({
            id: g.id,
            title: g.title,
            color: g.color || 'text-[#6c7ff5]',
            collapsed: false,
            dateRange: '',
            items: board.tasks
              .filter((t) => t.group_id === g.id)
              .map((t) => {
                const assignee = board.members.find((m) => m.id === t.assignee_id)
                const statusLabel =
                  board.statuses.find((s) => s.id === t.status_id)?.label ?? 'To Do'
                return {
                  id: t.id,
                  title: t.title,
                  hasChevron: true,
                  description: t.description ?? undefined,
                  personAvatars: assignee?.avatar_url ? [assignee.avatar_url] : [],
                  personNames: assignee ? [assignee.name] : [],
                  status: statusLabel,
                  date: fromISODate(t.due_date),
                  // Status "Done" berarti tugas selesai, walau kotak centangnya
                  // belum ditandai (data lama). Progres di Home memakai aturan
                  // yang sama sehingga angkanya konsisten.
                  checked: t.checked || statusLabel.trim().toLowerCase() === 'done',
                  priority: t.priority ?? null,
                  expanded: false,
                  subtasks: board.subtasks
                    .filter((s) => s.task_id === t.id)
                    .map((s) => ({
                      id: s.id,
                      text: s.text,
                      done: s.done,
                      parentId: s.parent_id,
                      assigneeId: s.assignee_id ?? null,
                      statusId: s.status_id ?? null,
                      date: fromISODate(s.due_date ?? null),
                      priority: s.priority ?? null,
                    })),
                  attachments: board.attachments
                    .filter((a) => a.task_id === t.id)
                    .map((a) => {
                      const link = a.url ?? linkUrlFromPath(a.storage_path)
                      return {
                        id: a.id,
                        name: a.name,
                        // Tautan tidak punya berkas di Storage, jadi storagePath dikosongkan.
                        storagePath: link ? null : (a.storage_path ?? null),
                        url: link,
                      }
                    }),
                  comments: board.comments
                    .filter((c) => c.task_id === t.id && !c.parent_id)
                    .map((c) => ({
                      id: c.id,
                      author: c.author_name,
                      text: c.body,
                      time: new Date(c.created_at).toLocaleString('en-US'),
                      avatar: c.author_avatar ?? undefined,
                      likes: c.likes,
                      replies: board.comments
                        .filter((r) => r.parent_id === c.id)
                        .map((r) => ({
                          id: r.id,
                          author: r.author_name,
                          text: r.body,
                          time: new Date(r.created_at).toLocaleString('en-US'),
                          avatar: r.author_avatar ?? undefined,
                        })),
                    })),
                }
              }),
          })),
        )
      }
      // Pastikan tiap blok punya id unik (data lama/seed bisa tanpa id).
      const seen = new Set<string>()
      const loaded = (board.docBlocks as DocBlock[]).map((b, i) => {
        const id = b.id && !seen.has(b.id) ? b.id : `block-${Date.now()}-${i}`
        seen.add(id)
        return { ...b, id }
      })
      setDocBlocks(loaded)
      setHistory([loaded])
      setHistoryIndex(0)
      setActiveBlockIndex(0)
      setDocLoaded(true)
    })()
      .catch((err) => {
        if (alive) setBoardError(err instanceof Error ? err.message : 'Gagal memuat board.')
      })
      .finally(() => {
        if (alive) setLoadingBoard(false)
      })
    return () => {
      alive = false
    }
  }, [rawScope, rawCard, reloadTick])

  // Deteksi sekali apakah kolom meta subtask sudah dimigrasi di Supabase.
  useEffect(() => {
    let alive = true
    getSubtaskColumns().then((cols) => {
      if (alive) setSubtaskColumns(cols)
    })
    return () => {
      alive = false
    }
  }, [])

  // Terjemahkan label status UI -> id kolom `statuses` di DB.
  // Id fallback ('todo', 'in-progress', ...) bukan UUID, jadi tidak boleh dikirim
  // ke database — kembalikan null supaya update tetap valid.
  const statusIdByLabel = (label: string) => {
    const id = statusList.find((s) => s.label === label)?.id ?? null
    return id && /^[0-9a-f]{8}-/i.test(id) ? id : null
  }

  // Kegagalan simpan tidak boleh ditelan diam-diam: tampilkan alasannya.
  const notifySaveError = (err: unknown) => {
    setNotice(
      `Gagal menyimpan perubahan: ${
        err instanceof Error ? err.message : 'penyimpanan tidak tersedia'
      }`,
    )
  }
  // Bintangi / lepas bintang project yang sedang dibuka. Perubahan disimpan ke
  // `project_members.favorite` sehingga ikut terlihat di Home dan sidebar.
  const isFavorite = favorites.some((f) => f.id === projectId)
  const handleToggleFavorite = async () => {
    if (!projectId || favoriteBusy) return
    const next = !isFavorite
    const snapshot = favorites
    setFavoriteBusy(true)
    // Optimistis: ubah tampilan dulu, kembalikan bila gagal.
    setFavorites((prev) =>
      next
        ? [...prev, { id: projectId, name: projectMeta?.name ?? cardTitle, scope: projectMeta?.scope ?? scopeTitle }]
        : prev.filter((f) => f.id !== projectId),
    )
    try {
      await setProjectFavorite(projectId, next)
    } catch (err) {
      setFavorites(snapshot)
      setNotice(
        `Gagal menyimpan favorit: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
      )
    } finally {
      setFavoriteBusy(false)
    }
  }

  const refreshMembers = async () => {
    if (!projectId) return
    const board = await loadBoard(projectId)
    setMembers(
      board.members.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        avatar: m.avatar_url || '',
      })),
    )
  }

  // Isi board yang masih kosong dengan template contoh (grup, tugas, subtask,
  // komentar, dan isi tab Doc) supaya terlihat seperti project yang sedang jalan.
  const handleFillTemplate = async () => {
    if (!projectId || fillingTemplate) return
    setFillingTemplate(true)
    setBoardError('')
    try {
      await applyProjectTemplate(projectId, pickTemplate(projectMeta?.name, projectMeta?.scope))
      setReloadTick((t) => t + 1)
    } catch (err) {
      setNotice(
        `Gagal mengisi template: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
      )
    } finally {
      setFillingTemplate(false)
    }
  }

  // Manage Labels Modal
  const [showManageLabels, setShowManageLabels] = useState(false)
  const [newLabelName, setNewLabelName] = useState('')
  const [newLabelColor, setNewLabelColor] = useState(COLOR_PALETTE[0])
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null)

  // ======================== MAIN TABLE FILTER & SORT STATES ========================
  const [searchQuery, setSearchQuery] = useState('')
  const [showSearchInput, setShowSearchInput] = useState(false)
  const [personFilter, setPersonFilter] = useState<string>('all')
  const [showPersonFilterMenu, setShowPersonFilterMenu] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [showStatusFilterMenu, setShowStatusFilterMenu] = useState(false)
  const [sortOption, setSortOption] = useState<'none' | 'name-asc' | 'name-desc' | 'date-asc' | 'date-desc'>('none')
  const [showSortMenu, setShowSortMenu] = useState(false)
  const [showMoreTableMenu, setShowMoreTableMenu] = useState(false)

  // Anchor popover sel: posisi + ukuran elemen pemicu, plus elemennya sendiri
  // supaya posisi bisa dihitung ulang saat tabel digulir.
  type CellAnchor = {
    top: number
    left: number
    width: number
    height: number
    el: HTMLElement | null
  }
  const rectToAnchor = (el: HTMLElement): CellAnchor => {
    const r = el.getBoundingClientRect()
    return { top: r.top, left: r.left, width: r.width, height: r.height, el }
  }

  // Floating Status Picker state (anchor = posisi sel, untuk popover portal)
  const [activeStatusPicker, setActiveStatusPicker] = useState<
    ({ groupId: string; taskId: string } & CellAnchor) | null
  >(null)

  // Row Assignee Picker state (anchor = posisi tombol, untuk menu portal)
  const [activeAssigneePicker, setActiveAssigneePicker] = useState<
    ({ groupId: string; taskId: string } & CellAnchor) | null
  >(null)

  // Row Date Picker state (anchor = posisi tombol tanggal)
  const [activeDatePicker, setActiveDatePicker] = useState<
    ({ groupId: string; taskId: string } & CellAnchor) | null
  >(null)

  // Inline "add subtask" di Main Table (key: `${groupId}:${taskId}`)
  const [openSubtaskFor, setOpenSubtaskFor] = useState<string | null>(null)
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({})
  // Subtask yang sedang dibuka (menampilkan sub-subtask-nya).
  const [expandedSubs, setExpandedSubs] = useState<Set<string>>(new Set())
  // Popover sel subtask (assignee/status/date), dengan posisi sel sebagai anchor.
  const [subCellMenu, setSubCellMenu] = useState<
    ({ key: string } & CellAnchor) | null
  >(null)

  // Popover kolom Files & Notes di Main Table (klik sel = kelola isinya).
  const [cellPanel, setCellPanel] = useState<
    ({ groupId: string; taskId: string; kind: 'files' | 'notes' } & CellAnchor) | null
  >(null)
  // Form tambah tautan (Drive) pada popover Files.
  const [linkName, setLinkName] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkError, setLinkError] = useState('')
  // Unggah berkas dari popover Files.
  const quickFileRef = useRef<HTMLInputElement>(null)
  const [filePickTask, setFilePickTask] = useState<{ groupId: string; taskId: string } | null>(null)
  const [fileBusy, setFileBusy] = useState(false)
  // Draf catatan pada popover Notes.
  const [noteDraft, setNoteDraft] = useState('')
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteError, setNoteError] = useState('')
  // Notifikasi ringkas kalau penyimpanan ke Supabase gagal.
  const [notice, setNotice] = useState<string | null>(null)

  // Hanya satu popover sel yang boleh terbuka.
  const closeAllCellPickers = () => {
    setActiveStatusPicker(null)
    setActiveDatePicker(null)
    setSubCellMenu(null)
    setActiveAssigneePicker(null)
    setCellPanel(null)
  }

  // Popover sel berposisi `fixed`. Saat tabel digulir, posisinya dihitung ulang
  // mengikuti elemen pemicu — bukan langsung ditutup, karena `scroll-behavior:
  // smooth` bisa memicu event scroll tepat setelah popover dibuka.
  useEffect(() => {
    const anyOpen =
      activeStatusPicker || activeDatePicker || subCellMenu || activeAssigneePicker || cellPanel
    if (!anyOpen) return

    let raf = 0
    const sync = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const resync = <T extends CellAnchor>(cur: T | null, set: (v: T | null) => void) => {
          if (!cur) return
          if (!cur.el || !document.body.contains(cur.el)) {
            set(null)
            return
          }
          const r = cur.el.getBoundingClientRect()
          if (r.top === cur.top && r.left === cur.left && r.width === cur.width) return
          set({ ...cur, top: r.top, left: r.left, width: r.width, height: r.height })
        }
        resync(activeStatusPicker, setActiveStatusPicker)
        resync(activeDatePicker, setActiveDatePicker)
        resync(subCellMenu, setSubCellMenu)
        resync(activeAssigneePicker, setActiveAssigneePicker)
        resync(cellPanel, setCellPanel)
      })
    }

    window.addEventListener('scroll', sync, true)
    window.addEventListener('resize', sync)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', sync, true)
      window.removeEventListener('resize', sync)
    }
  }, [activeStatusPicker, activeDatePicker, subCellMenu, activeAssigneePicker, cellPanel])

  // ======================== KOLOM FILES & NOTES (Main Table) ========================

  // Membuka popover sel Files / Notes (posisi mengikuti sel).
  const openCellPanel = (
    groupId: string,
    taskId: string,
    kind: 'files' | 'notes',
    el: HTMLElement,
  ) => {
    // Klik pada sel yang sama = tutup.
    if (cellPanel && cellPanel.taskId === taskId && cellPanel.kind === kind) {
      setCellPanel(null)
      return
    }
    closeAllCellPickers()
    setLinkError('')
    setLinkName('')
    setLinkUrl('')
    if (kind === 'notes') {
      const task = groups.find((g) => g.id === groupId)?.items.find((t) => t.id === taskId)
      setNoteDraft(task?.description ?? '')
    }
    setNoteError('')
    setCellPanel({ groupId, taskId, kind, ...rectToAnchor(el) })
  }

  const currentAttachments = (groupId: string, taskId: string) =>
    groups.find((g) => g.id === groupId)?.items.find((t) => t.id === taskId)?.attachments ?? []

  // Tambah lampiran berupa tautan (Google Drive dan sejenisnya).
  const handleAddLink = async () => {
    if (!cellPanel || cellPanel.kind !== 'files' || linkBusy) return
    const raw = linkUrl.trim()
    if (!raw) {
      setLinkError('Tempel tautan terlebih dahulu.')
      return
    }
    if (!normalizeLink(raw)) {
      setLinkError('Tautan tidak valid. Contoh: https://drive.google.com/file/d/...')
      return
    }
    const { groupId, taskId } = cellPanel
    const before = currentAttachments(groupId, taskId)
    setLinkBusy(true)
    setLinkError('')
    try {
      const row = await addAttachmentLink(taskId, linkName, raw)
      updateTask(groupId, taskId, {
        attachments: [
          ...before,
          {
            id: row.id,
            name: row.name,
            storagePath: row.storage_path ?? null,
            url: row.url ?? normalizeLink(raw),
            owner: me.name,
            avatar: me.avatar,
          },
        ],
      })
      setLinkName('')
      setLinkUrl('')
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Gagal menambahkan tautan.')
    } finally {
      setLinkBusy(false)
    }
  }

  // Unggah berkas dari popover Files (input file tersembunyi).
  const handleQuickFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const target = filePickTask
    setFilePickTask(null)
    if (!file || !target) return
    const before = currentAttachments(target.groupId, target.taskId)
    setFileBusy(true)
    setLinkError('')
    try {
      const row = await uploadAttachment(target.taskId, file)
      updateTask(target.groupId, target.taskId, {
        attachments: [
          ...before,
          {
            id: row.id,
            name: row.name,
            storagePath: row.storage_path ?? null,
            url: null,
            owner: me.name,
            avatar: me.avatar,
          },
        ],
      })
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Gagal mengunggah berkas.')
    } finally {
      setFileBusy(false)
    }
  }

  // Buka lampiran: tautan langsung dibuka, berkas memakai signed URL.
  const handleOpenAttachment = async (att: NonNullable<TaskItem['attachments']>[number]) => {
    if (att.url) {
      window.open(att.url, '_blank', 'noopener,noreferrer')
      return
    }
    if (!att.storagePath) {
      setLinkError('Lampiran ini tidak punya berkas maupun tautan.')
      return
    }
    const url = await getAttachmentUrl(att.storagePath)
    if (!url) {
      setLinkError(MISSING_BUCKET_MESSAGE)
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleRemoveAttachment = async (
    groupId: string,
    taskId: string,
    att: NonNullable<TaskItem['attachments']>[number],
  ) => {
    const before = currentAttachments(groupId, taskId)
    try {
      await deleteAttachmentWithFile(att.id, att.storagePath ?? null)
      updateTask(groupId, taskId, {
        attachments: before.filter((a) => a.id !== att.id),
      })
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Gagal menghapus lampiran.')
    }
  }

  // Simpan catatan tugas (disimpan di kolom `tasks.description`, sama dengan
  // isi kolom Description pada panel detail tugas).
  const handleSaveNote = async () => {
    if (!cellPanel || cellPanel.kind !== 'notes' || noteBusy) return
    const { groupId, taskId } = cellPanel
    const text = noteDraft.trim()
    setNoteBusy(true)
    setNoteError('')
    try {
      await updateTaskRow(taskId, { description: text || null })
      updateTask(groupId, taskId, { description: text || undefined })
      setCellPanel(null)
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Gagal menyimpan catatan.')
    } finally {
      setNoteBusy(false)
    }
  }

  // New Item Dialog modal
  const [showNewItemModal, setShowNewItemModal] = useState(false)
  const [newTaskTitle, setNewTaskTitle] = useState('New Item')
  const [newTaskGroup, setNewTaskGroup] = useState<string>('')
  const [newTaskAssignee, setNewTaskAssignee] = useState<string>('')
  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus>('')
  const [newTaskDate, setNewTaskDate] = useState<string>('')
  const [newTaskPriority, setNewTaskPriority] = useState<string>('medium')

  // Header (notifikasi & menu pengguna)
  const [showNotifications, setShowNotifications] = useState(false)
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false)

  // Modal pengganti prompt()/confirm() bawaan browser agar konsisten dengan UI.
  const [showAddGroupModal, setShowAddGroupModal] = useState(false)
  // Warna grup dipilih Project Manager (Tabel 3.5 skenario 11), bukan otomatis.
  const [newGroupColor, setNewGroupColor] = useState('#6c7ff5')
  const [newGroupName, setNewGroupName] = useState('')
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false)

  // Modal Popover dropdown states (matching slides)
  const [showGroupDropdown, setShowGroupDropdown] = useState(false)
  const [showPersonDropdown, setShowPersonDropdown] = useState(false)
  const [showStatusDropdown, setShowStatusDropdown] = useState(false)
  const [showDateDropdown, setShowDateDropdown] = useState(false)
  const [datePickerMonth, setDatePickerMonth] = useState(() => new Date().getMonth())
  const [datePickerYear, setDatePickerYear] = useState(() => new Date().getFullYear())
  const [datePickerDay, setDatePickerDay] = useState(() => new Date().getDate())
  const [datePickerTime, setDatePickerTime] = useState('12:00 AM')
  const [searchGroupQuery, setSearchGroupQuery] = useState('')
  const [searchPersonQuery, setSearchPersonQuery] = useState('')
  const [showInlineAddLabel, setShowInlineAddLabel] = useState(false)
  const [inlineLabelName, setInlineLabelName] = useState('')
  const [inlineLabelColor, setInlineLabelColor] = useState('#f59e0b')

  // Add column modal
  const [showAddColumnMenu, setShowAddColumnMenu] = useState(false)
  // Kolom tambahan di Main Table. Files & Notes tampil default supaya berkas/
  // tautan dan catatan bisa langsung diisi dari tabel.
  const [extraColumns, setExtraColumns] = useState<string[]>(['Priority', 'Files', 'Notes'])

  // Kolom yang pernah ditambahkan (Files, Notes, dst) dipulihkan per project.
  useEffect(() => {
    if (!projectId) return
    try {
      const raw = localStorage.getItem(`invisual.table-columns.${projectId}`)
      if (!raw) return
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((c): c is string => typeof c === 'string')
        if (valid.length) setExtraColumns(valid)
      }
    } catch {
      // Data lokal rusak / tidak tersedia: pakai kolom bawaan.
    }
  }, [projectId])
  // ======================== TASK DETAIL MODAL (klik task) ========================
  const [detailTask, setDetailTask] = useState<{ groupId: string; taskId: string } | null>(null)
  const [detailStatusOpen, setDetailStatusOpen] = useState(false)
  const [detailPersonAnchor, setDetailPersonAnchor] = useState<{
    top: number
    left: number
    width: number
    height: number
  } | null>(null)
  const [detailDateOpen, setDetailDateOpen] = useState(false)
  const [detailMaximized, setDetailMaximized] = useState(false)
  const [detailSubtaskInput, setDetailSubtaskInput] = useState('')
  const [detailComment, setDetailComment] = useState('')
  const [detailShowSubtasks, setDetailShowSubtasks] = useState(true)
  const [detailShowAttach, setDetailShowAttach] = useState(true)
  const [detailReplyTo, setDetailReplyTo] = useState<string | null>(null)
  const [detailReplyText, setDetailReplyText] = useState('')
  const [attachmentBusy, setAttachmentBusy] = useState(false)
  const [commentSearch, setCommentSearch] = useState('')
  const [showCommentSearch, setShowCommentSearch] = useState(false)
  const [showCommentMention, setShowCommentMention] = useState(false)
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null)

  const openTaskDetail = (groupId: string, taskId: string) => {
    setDetailTask({ groupId, taskId })
    setDetailStatusOpen(false)
    setDetailPersonAnchor(null)
    setDetailDateOpen(false)
    setDetailMaximized(false)
    setDetailSubtaskInput('')
    setDetailComment('')
  }

  const closeTaskDetail = () => {
    setDetailTask(null)
    setDetailStatusOpen(false)
    setDetailPersonAnchor(null)
    setDetailDateOpen(false)
  }

  // ======================== DOC TAB STATE & HISTORY ========================
  const [docBlocks, setDocBlocks] = useState<DocBlock[]>([])
  const [history, setHistory] = useState<DocBlock[][]>([[]])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [activeBlockIndex, setActiveBlockIndex] = useState(0)
  // Input file tersembunyi untuk blok gambar & berkas pada tab Doc.
  const docImageInputRef = useRef<HTMLInputElement>(null)
  const docFileInputRef = useRef<HTMLInputElement>(null)
  const [imageTargetBlock, setImageTargetBlock] = useState<string | null>(null)
  const [docFileTarget, setDocFileTarget] = useState<string | null>(null)
  const [docUploading, setDocUploading] = useState(false)
  // Cache URL bertanda tangan untuk berkas Doc (path Storage -> URL).
  const [docFileUrls, setDocFileUrls] = useState<Record<string, string>>({})
  // Seleksi teks di dalam blok (untuk mengubah HANYA teks yang di-blok).
  const selectionRef = useRef<{ index: number; start: number; end: number } | null>(null)
  const [lastUpdated, setLastUpdated] = useState('')

  // Simpan isi tab Doc ke Supabase (debounce 800ms).
  // Jangan jalan sebelum dokumen asli selesai dimuat, kalau tidak isi kosong
  // akan menimpa dokumen yang sudah tersimpan.
  useEffect(() => {
    if (!projectId || !docLoaded) return
    const t = setTimeout(() => {
      saveDoc(projectId, docBlocks).catch((err) => {
        setNotice(
          `Gagal menyimpan dokumen: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
        )
      })
    }, 800)
    return () => clearTimeout(t)
  }, [projectId, docBlocks, docLoaded])

  // Doc toolbars dropdown states
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [showTextStyleDropdown, setShowTextStyleDropdown] = useState(false)
  const [showAlignMenu, setShowAlignMenu] = useState(false)
  const [showStyleMenu, setShowStyleMenu] = useState(false)
  const [showMentionMenu, setShowMentionMenu] = useState(false)

  // Slash command menu ("/" untuk ganti tipe blok) — blockId yang sedang membuka menu.
  const [slashMenuBlock, setSlashMenuBlock] = useState<string | null>(null)
  const [slashQuery, setSlashQuery] = useState('')
  // Blok yang baru ditambah, supaya kursor langsung fokus (seperti doc asli).
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null)

  // ======================== STATUS LABEL MANAGEMENT ========================

  const handleAddLabel = async () => {
    if (!newLabelName.trim()) return
    const label = newLabelName.trim()
    let id = `custom-${Date.now()}`
    if (projectId) {
      const row = await createStatus(projectId, label, newLabelColor, statusList.length).catch(
        () => null,
      )
      if (row) id = row.id
    }
    setStatusList((prev) => [...prev, { id, label, colorCode: newLabelColor }])
    setNewLabelName('')
    setNewLabelColor(COLOR_PALETTE[0])
  }

  const handleDeleteLabel = (id: string) => {
    if (projectId) deleteStatus(id).catch(notifySaveError)
    setStatusList((prev) => prev.filter((s) => s.id !== id))
  }

  const handleUpdateLabelColor = (id: string, colorCode: string) => {
    if (projectId) updateStatusColor(id, colorCode).catch(notifySaveError)
    setStatusList((prev) => prev.map((s) => (s.id === id ? { ...s, colorCode } : s)))
  }

  // ======================== MAIN TABLE FUNCTIONS ========================

  // Select a status from the ordered dropdown list
  const setTaskStatus = (groupId: string, taskId: string, newStatus: TaskStatus) => {
    // Status "Done" sekaligus menandai tugas selesai, dan sebaliknya. Tanpa ini
    // `checked` dan status bisa berbeda sehingga progres project tidak berubah
    // walaupun semua tugas sudah dipindahkan ke Done.
    const isDone = newStatus.trim().toLowerCase() === 'done'
    if (projectId) {
      updateTaskRow(taskId, {
        status_id: statusIdByLabel(newStatus),
        checked: isDone,
      }).catch(notifySaveError)
    }
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) =>
            t.id === taskId ? { ...t, status: newStatus, checked: isDone } : t,
          ),
        }
      })
    )
    setActiveStatusPicker(null)
  }

  // ======================== TASK LIST HANDLERS ========================

  // Menetapkan penanggung jawab tugas.
  // Tabel `tasks` hanya punya satu kolom `assignee_id`, jadi penugasan bersifat
  // tunggal: memilih anggota lain MENGGANTIKAN yang lama, dan memilih anggota
  // yang sama akan melepas penugasan. Sebelumnya klik anggota yang sudah
  // ditugaskan tidak mengubah apa pun (anggota selalu ditambahkan kembali).
  //
  // Hanya Project Manager yang boleh menetapkan penanggung jawab (F-13):
  // pembagian tugas adalah wewenang PM, Member hanya melihat.
  const toggleTaskAssignee = (groupId: string, taskId: string, member: (typeof members)[0]) => {
    if (!can.assignTasks) {
      setNotice('Hanya Project Manager yang dapat mengubah penanggung jawab tugas.')
      return
    }
    const current = groups.find((g) => g.id === groupId)?.items.find((t) => t.id === taskId)
    const alreadyAssigned = (current?.personNames || [])[0] === member.name
    const next = alreadyAssigned ? null : member
    if (projectId) {
      updateTaskRow(taskId, { assignee_id: next ? next.id : null }).catch(notifySaveError)
    }
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) =>
            t.id !== taskId
              ? t
              : {
                  ...t,
                  personNames: next ? [next.name] : [],
                  personAvatars: next ? [next.avatar] : [],
                },
          ),
        }
      }),
    )
  }

  // Melepas penanggung jawab tugas (assignee_id -> null).
  const clearTaskAssignee = (groupId: string, taskId: string) => {
    if (!can.assignTasks) {
      setNotice('Hanya Project Manager yang dapat mengubah penanggung jawab tugas.')
      return
    }
    if (projectId) updateTaskRow(taskId, { assignee_id: null }).catch(notifySaveError)
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) =>
            t.id !== taskId ? t : { ...t, personNames: [], personAvatars: [] },
          ),
        }
      }),
    )
  }

  // Set prioritas task (dipakai kolom Priority di Main Table & panel detail)
  const setTaskPriority = (groupId: string, taskId: string, priority: string) => {
    if (projectId) updateTaskRow(taskId, { priority: priority as Priority }).catch(notifySaveError)
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== groupId
          ? g
          : { ...g, items: g.items.map((t) => (t.id === taskId ? { ...t, priority } : t)) },
      ),
    )
  }

  // Set task date
  const setTaskDate = (groupId: string, taskId: string, newDate: string) => {
    if (projectId) {
      updateTaskRow(taskId, { due_date: toISODate(newDate) }).catch(notifySaveError)
    }
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) => (t.id === taskId ? { ...t, date: newDate } : t)),
        }
      })
    )
    setActiveDatePicker(null)
  }

  // Toggle task checkbox
  const toggleTaskCheck = (groupId: string, taskId: string) => {
    if (projectId) {
      const current = groups.find((g) => g.id === groupId)?.items.find((t) => t.id === taskId)
      if (current) updateTaskRow(taskId, { checked: !current.checked }).catch(notifySaveError)
    }
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) => (t.id === taskId ? { ...t, checked: !t.checked } : t)),
        }
      })
    )
  }

  // Toggle all checkboxes in a group
  const toggleAllGroupTasks = (groupId: string) => {
    const group = groups.find((g) => g.id === groupId)
    if (!group) return
    const nextChecked = !group.items.every((t) => t.checked)
    if (projectId) {
      group.items.forEach((t) => {
        if (t.checked === nextChecked) return
        updateTaskRow(t.id, { checked: nextChecked }).catch((err) => {
          setNotice(
            `Gagal menyimpan centang: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
          )
        })
      })
    }
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) => ({ ...t, checked: nextChecked })),
        }
      })
    )
  }

  // Toggle expand subpanel
  const toggleTaskExpand = (groupId: string, taskId: string) => {
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) =>
            t.id === taskId ? { ...t, expanded: !t.expanded } : t
          ),
        }
      })
    )
  }

  // Toggle group collapse
  const toggleGroupCollapse = (groupId: string) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, collapsed: !g.collapsed } : g))
    )
  }

  // Buka modal New Item dengan nilai awal dari data nyata.
  const openNewItemModal = (date?: string, status?: string) => {
    // Hanya Project Manager yang boleh membuat tugas (UC-03).
    if (!can.createTasks) {
      setNotice('Hanya Project Manager yang dapat membuat tugas baru.')
      return
    }
    setNewTaskTitle('New Item')
    setNewTaskGroup(groups[0]?.id ?? '')
    setNewTaskAssignee('')
    setNewTaskStatus(status ?? statusList[0]?.label ?? '')
    setNewTaskDate(date ?? '')
    setNewTaskPriority('medium')
    setShowGroupDropdown(false)
    setShowPersonDropdown(false)
    setShowStatusDropdown(false)
    setShowDateDropdown(false)
    setShowNewItemModal(true)
  }

  // Submit new task from modal
  const handleCreateNewTask = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTaskTitle.trim()) return

    const selectedMember = members.find((m) => m.name === newTaskAssignee)
    const statusLabel = newTaskStatus || statusList[0]?.label || 'To Do'
    const groupId = groups.some((g) => g.id === newTaskGroup) ? newTaskGroup : groups[0]?.id ?? null
    let id = `task-${Date.now()}`

    if (projectId) {
      const row = await createTask({
        project_id: projectId,
        group_id: groupId,
        status_id: statusIdByLabel(statusLabel),
        title: newTaskTitle.trim(),
        due_date: toISODate(newTaskDate),
        assignee_id: selectedMember?.id ?? null,
        priority: newTaskPriority as Priority,
      }).catch((err) => {
        setNotice(
          `Gagal membuat tugas: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
        )
        return null
      })
      if (row) id = row.id
    }

    const newItem: TaskItem = {
      id,
      title: newTaskTitle.trim(),
      hasChevron: true,
      description: undefined,
      personAvatars: selectedMember ? [selectedMember.avatar] : [],
      personNames: selectedMember ? [selectedMember.name] : [],
      status: statusLabel,
      date: newTaskDate,
      checked: false,
      priority: newTaskPriority,
      expanded: false,
    }

    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return { ...g, items: [...g.items, newItem] }
      })
    )

    setNewTaskTitle('New Item')
    setShowNewItemModal(false)
    setShowGroupDropdown(false)
    setShowPersonDropdown(false)
    setShowStatusDropdown(false)
    setShowDateDropdown(false)
  }

  // Inline rename task
  const updateTaskTitle = (groupId: string, taskId: string, newTitle: string) => {
    if (projectId) updateTaskRow(taskId, { title: newTitle }).catch(notifySaveError)
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) => (t.id === taskId ? { ...t, title: newTitle } : t)),
        }
      })
    )
  }

  // Update task description from the detail modal
  const updateTaskDescription = (groupId: string, taskId: string, description: string) => {
    if (projectId) updateTaskRow(taskId, { description }).catch(notifySaveError)
    setGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g
        return {
          ...g,
          items: g.items.map((t) => (t.id === taskId ? { ...t, description } : t)),
        }
      })
    )
  }

  // Generic partial update for a task (subtasks, attachments, comments)
  const updateTask = (groupId: string, taskId: string, patch: Partial<TaskItem>) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === groupId
          ? { ...g, items: g.items.map((t) => (t.id === taskId ? { ...t, ...patch } : t)) }
          : g
      )
    )
  }

  // ======================== SUBTASK QUICK-ADD (Main Table) ========================
  const addTaskSubtask = async (
    groupId: string,
    taskId: string,
    text: string,
    parentId: string | null = null,
  ) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const task = groups.find((g) => g.id === groupId)?.items.find((t) => t.id === taskId)
    const subs = task?.subtasks || []
    let id = `sub-${Date.now()}`
    if (projectId) {
      const row = await addSubtaskRow(taskId, trimmed, subs.length, parentId).catch(() => null)
      if (row) id = row.id
    }
    updateTask(groupId, taskId, {
      subtasks: [...subs, { id, text: trimmed, done: false, parentId }],
    })
  }

  const toggleTaskSubtask = (groupId: string, taskId: string, subId: string) => {
    const task = groups.find((g) => g.id === groupId)?.items.find((t) => t.id === taskId)
    const sub = (task?.subtasks || []).find((s) => s.id === subId)
    if (projectId && sub) setSubtaskDone(subId, !sub.done).catch(notifySaveError)
    updateTask(groupId, taskId, {
      subtasks: (task?.subtasks || []).map((s) => (s.id === subId ? { ...s, done: !s.done } : s)),
    })
  }

  const deleteTaskSubtask = (groupId: string, taskId: string, subId: string) => {
    if (projectId) deleteSubtaskRow(subId).catch(notifySaveError)
    const task = groups.find((g) => g.id === groupId)?.items.find((t) => t.id === taskId)
    const all = task?.subtasks || []
    // Buang subtask ini beserta seluruh turunannya (DB sudah cascade).
    const doomed = new Set<string>([subId])
    let grew = true
    while (grew) {
      grew = false
      for (const s of all) {
        if (s.parentId && doomed.has(s.parentId) && !doomed.has(s.id)) {
          doomed.add(s.id)
          grew = true
        }
      }
    }
    updateTask(groupId, taskId, { subtasks: all.filter((s) => !doomed.has(s.id)) })
  }

  // ======================== NESTED SUBTASK ROWS (Main Table) ========================
  // Ubah meta subtask (assignee/status/due date/priority) dari baris Main Table.
  const updateSubtaskField = (
    groupId: string,
    taskId: string,
    subId: string,
    appPatch: Partial<{
      assigneeId: string | null
      statusId: string | null
      date: string | null
      priority: string | null
    }>,
    dbPatch: Parameters<typeof updateSubtaskRow>[1],
  ) => {
    // Kolom yang belum ada di database tidak boleh diubah di UI: kalau tetap
    // diterapkan, perubahan akan hilang setelah refresh.
    const columnFor: Record<string, string> = {
      assigneeId: 'assignee_id',
      statusId: 'status_id',
      date: 'due_date',
      priority: 'priority',
    }
    const missing = Object.keys(appPatch).filter(
      (key) => subtaskColumns && !subtaskColumns.has(columnFor[key] ?? key),
    )
    if (missing.length > 0) {
      setNotice(MISSING_SUBTASK_COLUMNS_MESSAGE)
      setSubCellMenu(null)
      return
    }

    if (projectId)
      updateSubtaskRow(subId, dbPatch).catch((e: unknown) => {
        const msg =
          e && typeof e === 'object' && 'message' in e
            ? String((e as { message: unknown }).message)
            : ''
        setNotice(`Gagal menyimpan perubahan subtask: ${msg || 'penyimpanan tidak tersedia'}`)
      })
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              items: g.items.map((t) =>
                t.id !== taskId
                  ? t
                  : {
                      ...t,
                      subtasks: (t.subtasks || []).map((s) =>
                        s.id === subId ? { ...s, ...appPatch } : s,
                      ),
                    },
              ),
            },
      ),
    )
    setSubCellMenu(null)
  }

  // Anak langsung dari sebuah parent (task -> parentId null, subtask -> subId).
  const subChildren = (task: TaskItem, parentId: string | null) =>
    (task.subtasks || []).filter((s) => (s.parentId ?? null) === parentId)

  const toggleSubExpand = (id: string) =>
    setExpandedSubs((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // Render subtask sebagai baris tabel (indentasi sesuai kedalaman) + input tambah.
  const renderSubtaskRows = (
    groupId: string,
    task: TaskItem,
    parentId: string | null,
    depth: number,
  ): React.ReactNode[] => {
    const rows: React.ReactNode[] = []
    for (const s of subChildren(task, parentId)) {
      const kids = subChildren(task, s.id)
      const isOpen = expandedSubs.has(s.id)
      const inputKey = `sub:${s.id}`
      const blanks = (
        <>
          <td className="border-r border-neutral-800/80" />
          <td className="border-r border-neutral-800/80" />
          <td className="border-r border-neutral-800/80" />
          {extraColumns.map((c) => (
            <td key={c} className="border-r border-neutral-800/80" />
          ))}
          <td />
        </>
      )

      // Sel meta subtask yang bisa diubah: Assignee, Status, Date, Priority.
      const assigneeMember = members.find((m) => m.id === s.assigneeId)
      const statusDef = statusList.find((st) => st.id === s.statusId)
      const isMenuOpen = (field: string) => subCellMenu?.key === `sub:${s.id}:${field}`
      const toggleMenu = (field: string, el: HTMLElement) => {
        if (isMenuOpen(field)) {
          setSubCellMenu(null)
          return
        }
        closeAllCellPickers()
        setSubCellMenu({ key: `sub:${s.id}:${field}`, ...rectToAnchor(el) })
      }
      const metaCells = (
        <>
          {/* Assignee subtask. Hanya PM yang boleh menetapkan; Member melihat. */}
          <td className="px-4 py-2 border-r border-neutral-800/80 text-center relative">
            {can.assignTasks ? (
              <button
                type="button"
                onClick={(e) => toggleMenu('assignee', e.currentTarget)}
                className="inline-flex items-center justify-center hover:opacity-80 transition cursor-pointer"
                title="Ubah assignee subtask"
              >
                {assigneeMember ? (
                  <PersonAvatar
                    name={assigneeMember.name}
                    avatar={assigneeMember.avatar}
                    size={24}
                    className="border border-neutral-800"
                  />
                ) : (
                  <UserIcon size={14} className="text-neutral-500" />
                )}
              </button>
            ) : (
              <span
                className="inline-flex items-center justify-center"
                title={assigneeMember ? `Penanggung jawab: ${assigneeMember.name}` : 'Belum ditugaskan'}
              >
                {assigneeMember ? (
                  <PersonAvatar
                    name={assigneeMember.name}
                    avatar={assigneeMember.avatar}
                    size={24}
                    className="border border-neutral-800"
                  />
                ) : (
                  <UserIcon size={14} className="text-neutral-600" />
                )}
              </span>
            )}
            {can.assignTasks && isMenuOpen('assignee') && subCellMenu && (
              <TablePopover
                anchor={subCellMenu}
                width={208}
                estimatedHeight={Math.min(members.length, 6) * 34 + 56}
                ariaLabel="Assign member subtask"
                onClose={() => setSubCellMenu(null)}
              >
                <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80 mb-1">
                  Assign Member
                </div>
                <div className="space-y-1 max-h-56 overflow-y-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => {
                      updateSubtaskField(groupId, task.id, s.id, { assigneeId: null }, { assignee_id: null })
                      setSubCellMenu(null)
                    }}
                    className="w-full px-2 py-1.5 rounded-lg text-xs text-neutral-400 hover:bg-neutral-800 transition cursor-pointer text-left"
                  >
                    — Tidak ada
                  </button>
                  {members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        updateSubtaskField(
                          groupId,
                          task.id,
                          s.id,
                          { assigneeId: m.id },
                          { assignee_id: m.id },
                        )
                        setSubCellMenu(null)
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-neutral-800 transition cursor-pointer text-left"
                    >
                      <div className="w-5 h-5 rounded-full overflow-hidden border border-neutral-700 shrink-0">
                        <PersonAvatar name={m.name} avatar={m.avatar} size={20} />
                      </div>
                      <span className="text-neutral-200 text-xs">{m.name}</span>
                      {s.assigneeId === m.id && <Check size={12} className="ml-auto text-blue-400" />}
                    </button>
                  ))}
                </div>
              </TablePopover>
            )}
          </td>

          {/* Status */}
          <td className="p-0 border-r border-neutral-800/80">
            <button
              type="button"
              onClick={(e) => toggleMenu('status', e.currentTarget)}
              className="w-full h-full py-2.5 px-3 text-center text-xs tracking-wide transition cursor-pointer flex items-center justify-center gap-1.5 hover:brightness-90"
              style={{
                backgroundColor: statusDef?.colorCode || '#94a3b8',
                color: getContrastText(statusDef?.colorCode || '#94a3b8'),
              }}
              title="Ubah status subtask"
            >
              <span>{statusDef?.label || '—'}</span>
              <ChevronDown size={12} className="opacity-70" />
            </button>
            {isMenuOpen('status') && subCellMenu && (
              <TablePopover
                anchor={subCellMenu}
                width={176}
                estimatedHeight={statusList.length * 32 + 20}
                ariaLabel="Pilih status subtask"
                onClose={() => setSubCellMenu(null)}
              >
                {statusList.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      updateSubtaskField(
                        groupId,
                        task.id,
                        s.id,
                        { statusId: statusIdByLabel(st.label) },
                        { status_id: statusIdByLabel(st.label) },
                      )
                      setSubCellMenu(null)
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-neutral-800 transition cursor-pointer text-left"
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.colorCode }} />
                    <span className="text-neutral-200">{st.label}</span>
                    {s.statusId === statusIdByLabel(st.label) && (
                      <Check size={12} className="ml-auto text-blue-400" />
                    )}
                  </button>
                ))}
              </TablePopover>
            )}
          </td>

          {/* Date */}
          <td className="px-4 py-2 border-r border-neutral-800/80 text-center">
            <button
              type="button"
              onClick={(e) => toggleMenu('date', e.currentTarget)}
              className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-neutral-200 transition cursor-pointer"
              title="Ubah tanggal subtask"
            >
              {s.date ? <span className="text-[11px]">{s.date}</span> : <CalendarDays size={14} className="text-neutral-500" />}
            </button>
            {isMenuOpen('date') && subCellMenu && (
              <TablePopover
                anchor={subCellMenu}
                width={192}
                estimatedHeight={120}
                ariaLabel="Pilih tanggal subtask"
                onClose={() => setSubCellMenu(null)}
              >
                <input
                  type="date"
                  className="w-full bg-[#282a32] border border-neutral-700/60 rounded-md px-2 py-1 text-xs text-neutral-200 outline-none"
                  onChange={(e) => {
                    updateSubtaskField(
                      groupId,
                      task.id,
                      s.id,
                      { date: e.target.value ? fromISODate(e.target.value) : null },
                      { due_date: e.target.value || null },
                    )
                    setSubCellMenu(null)
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    updateSubtaskField(groupId, task.id, s.id, { date: null }, { due_date: null })
                    setSubCellMenu(null)
                  }}
                  className="w-full mt-1 px-2 py-1.5 rounded-lg text-xs text-neutral-400 hover:bg-neutral-800 transition cursor-pointer text-left"
                >
                  Hapus tanggal
                </button>
              </TablePopover>
            )}
          </td>

          {/* Priority */}
          <td className="px-4 py-2 border-r border-neutral-800/80 text-center relative">
            <PriorityMenu
              value={s.priority ?? null}
              onSelect={(p) =>
                updateSubtaskField(groupId, task.id, s.id, { priority: p }, { priority: p })
              }
            />
          </td>

          {extraColumns.map((c) => (
            <td key={c} className="border-r border-neutral-800/80" />
          ))}
          <td />
        </>
      )

      rows.push(
        <tr
          key={s.id}
          className="border-b border-neutral-800/60 hover:bg-white/[0.02] transition-colors group/sub"
        >
          <td className="px-3 py-2 text-center border-r border-neutral-800/80">
            <button
              type="button"
              onClick={() => toggleTaskSubtask(groupId, task.id, s.id)}
              className={`w-4 h-4 rounded border flex items-center justify-center transition cursor-pointer mx-auto ${
                s.done ? 'bg-blue-600 border-blue-500 text-white' : 'border-neutral-600 hover:border-neutral-400'
              }`}
            >
              {s.done && <Check size={12} strokeWidth={3} />}
            </button>
          </td>
          <td className="px-4 py-2 border-r border-neutral-800/80">
            <div className="flex items-center gap-1.5" style={{ paddingLeft: (depth + 1) * 24 }}>
              {kids.length > 0 ? (
                <button
                  type="button"
                  onClick={() => toggleSubExpand(s.id)}
                  className="p-0.5 text-neutral-500 hover:text-neutral-300 transition cursor-pointer"
                  title="Expand subtask"
                >
                  <ChevronRight
                    size={13}
                    className={`transition-transform duration-200 ${isOpen ? 'rotate-90 text-blue-400' : ''}`}
                  />
                </button>
              ) : (
                <span className="w-[18px] shrink-0" />
              )}
              <span className={`text-xs ${s.done ? 'text-neutral-500 line-through' : 'text-neutral-300'}`}>
                {s.text}
              </span>
              {kids.length > 0 && (
                <span className="text-[10px] text-neutral-500">({kids.length})</span>
              )}
              <button
                type="button"
                onClick={() => setOpenSubtaskFor(inputKey)}
                className="ml-auto p-0.5 rounded text-neutral-500 hover:text-blue-400 opacity-0 group-hover/sub:opacity-100 transition cursor-pointer"
                title="Tambah sub-subtask"
                aria-label="Tambah sub-subtask"
              >
                <Plus size={13} strokeWidth={2.5} />
              </button>
              {can.deleteTasks && (
                <button
                  type="button"
                  onClick={() => deleteTaskSubtask(groupId, task.id, s.id)}
                  className="p-0.5 rounded text-neutral-600 hover:text-rose-400 opacity-0 group-hover/sub:opacity-100 transition cursor-pointer"
                  title="Hapus subtask"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </td>
          {metaCells}
        </tr>,
      )

      if (openSubtaskFor === inputKey) {
        rows.push(
          <tr key={`${s.id}-input`} className="border-b border-neutral-800/60">
            <td className="border-r border-neutral-800/80" />
            <td className="px-4 py-1.5 border-r border-neutral-800/80">
              <div className="flex items-center gap-2" style={{ paddingLeft: (depth + 2) * 24 }}>
                <input
                  type="text"
                  autoFocus
                  value={subtaskDrafts[inputKey] || ''}
                  onChange={(e) => setSubtaskDrafts((d) => ({ ...d, [inputKey]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addTaskSubtask(groupId, task.id, subtaskDrafts[inputKey] || '', s.id)
                      setSubtaskDrafts((d) => ({ ...d, [inputKey]: '' }))
                    }
                    if (e.key === 'Escape') setOpenSubtaskFor(null)
                  }}
                  placeholder="Add subtask..."
                  className="flex-1 bg-transparent text-xs text-neutral-200 placeholder:text-neutral-500 outline-none border-b border-neutral-700/60 pb-0.5"
                />
                <button
                  type="button"
                  onClick={() => {
                    addTaskSubtask(groupId, task.id, subtaskDrafts[inputKey] || '', s.id)
                    setSubtaskDrafts((d) => ({ ...d, [inputKey]: '' }))
                  }}
                  className="text-[10px] font-semibold text-blue-400 hover:text-blue-300 transition cursor-pointer"
                >
                  Add
                </button>
              </div>
            </td>
            {blanks}
          </tr>,
        )
      }

      if (isOpen && kids.length > 0) {
        rows.push(...renderSubtaskRows(groupId, task, s.id, depth + 1))
      }
    }
    return rows
  }

  // Bulk actions count
  const allTasks = groups.flatMap((g) => g.items)
  const selectedTasks = allTasks.filter((t) => t.checked)

  // Bulk delete
  const handleBulkDelete = async () => {
    const ids = selectedTasks.map((t) => t.id)
    if (projectId && ids.length) {
      try {
        await deleteTasks(ids)
      } catch (err) {
        setNotice(
          `Gagal menghapus tugas: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
        )
      }
    }
    setGroups((prev) =>
      prev.map((g) => ({
        ...g,
        items: g.items.filter((t) => !t.checked),
      }))
    )
    setShowBulkDeleteModal(false)
  }

  // Bulk set status
  const handleBulkSetStatus = (status: string) => {
    const statusId = statusIdByLabel(status)
    // Samakan `checked` dengan status "Done", seperti setTaskStatus.
    const isDone = status.trim().toLowerCase() === 'done'
    if (projectId) {
      selectedTasks.forEach((t) => {
        updateTaskRow(t.id, { status_id: statusId, checked: isDone }).catch((err) => {
          setNotice(
            `Gagal menyimpan status: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
          )
        })
      })
    }
    setGroups((prev) =>
      prev.map((g) => ({
        ...g,
        items: g.items.map((t) => (t.checked ? { ...t, status, checked: isDone } : t)),
      }))
    )
  }

  // Expand / collapse all groups
  const expandAllGroups = () => {
    setGroups((prev) => prev.map((g) => ({ ...g, collapsed: false })))
    setShowMoreTableMenu(false)
  }

  const collapseAllGroups = () => {
    setGroups((prev) => prev.map((g) => ({ ...g, collapsed: true })))
    setShowMoreTableMenu(false)
  }

  // Add new group
  const handleAddNewGroup = async () => {
    const groupName = newGroupName.trim()
    if (!groupName) return
    // Warna dipilih PM pada modal; disimpan sebagai kelas teks Tailwind agar
    // konsisten dengan cara grup yang sudah ada dirender.
    const color = `text-[${newGroupColor}]`
    let id = `group-${Date.now()}`
    if (projectId) {
      const row = await createGroup(projectId, groupName, color, groups.length).catch((err) => {
        setNotice(
          `Gagal membuat grup: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
        )
        return null
      })
      if (row) id = row.id
    }
    const newGroup: TaskGroup = {
      id,
      title: groupName,
      color,
      collapsed: false,
      dateRange: '',
      items: [],
    }
    setGroups((prev) => [...prev, newGroup])
    setNewGroupName('')
    setShowAddGroupModal(false)
    setShowMoreTableMenu(false)
  }

  // Export to CSV
  const exportToCSV = () => {
    const cell = (value: string) => `"${(value ?? '').replace(/"/g, '""')}"`
    const rows: string[][] = [['Group', 'Item', 'Assignees', 'Status', 'Date']]
    groups.forEach((g) => {
      g.items.forEach((item) => {
        rows.push([
          g.title,
          item.title,
          (item.personNames || []).join('; '),
          item.status,
          item.date,
        ])
      })
    })
    const csvContent =
      'data:text/csv;charset=utf-8,' + rows.map((row) => row.map(cell).join(',')).join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `${cardTitle.toLowerCase()}-tasks.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setShowMoreTableMenu(false)
  }

  // Add custom column
  const handleAddColumn = (colName: string) => {
    if (!extraColumns.includes(colName)) {
      const next = [...extraColumns, colName]
      setExtraColumns(next)
      // Simpan agar kolom (mis. Files, Notes) tetap ada setelah halaman dimuat ulang.
      if (projectId) {
        try {
          localStorage.setItem(`invisual.table-columns.${projectId}`, JSON.stringify(next))
        } catch {
          // Penyimpanan lokal tidak tersedia: kolom tetap berlaku untuk sesi ini.
        }
      }
    }
    setShowAddColumnMenu(false)
  }

  // Filtered and sorted tasks for rendering
  const processedGroups = useMemo(() => {
    return groups.map((group) => {
      let items = group.items.filter((item) => {
        // Search query
        if (
          searchQuery &&
          !item.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
          !(item.description || '').toLowerCase().includes(searchQuery.toLowerCase())
        ) {
          return false
        }
        // Person filter
        if (personFilter !== 'all') {
          const names = item.personNames || []
          if (!names.includes(personFilter)) return false
        }
        // Status filter
        if (statusFilter !== 'all') {
          if (item.status !== statusFilter) return false
        }
        return true
      })

      // Sorting
      if (sortOption === 'name-asc') {
        items = [...items].sort((a, b) => a.title.localeCompare(b.title))
      } else if (sortOption === 'name-desc') {
        items = [...items].sort((a, b) => b.title.localeCompare(a.title))
      } else if (sortOption === 'date-asc') {
        items = [...items].sort((a, b) => a.date.localeCompare(b.date))
      } else if (sortOption === 'date-desc') {
        items = [...items].sort((a, b) => b.date.localeCompare(a.date))
      }

      return {
        ...group,
        items,
      }
    })
  }, [groups, searchQuery, personFilter, statusFilter, sortOption])

  // ======================== DOC TAB HELPERS ========================
  const commitBlocksChange = (newBlocks: DocBlock[]) => {
    setDocBlocks(newBlocks)
    const newHistory = history.slice(0, historyIndex + 1)
    newHistory.push(newBlocks)
    setHistory(newHistory)
    setHistoryIndex(newHistory.length - 1)
    const now = new Date()
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    setLastUpdated(`Today, ${timeStr}`)
  }

  const canUndo = historyIndex > 0
  const canRedo = historyIndex < history.length - 1

  // Pilih gambar untuk blok `image`. Berkas diunggah ke Supabase Storage
  // (bucket project-docs) dan blok menyimpan path-nya, sesuai Subbab 4.2.1.
  const handleDocImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const targetId = imageTargetBlock
    setImageTargetBlock(null)
    if (!file || !targetId || !projectId) return
    if (!file.type.startsWith('image/')) {
      setNotice('File harus berupa gambar.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setNotice('Ukuran gambar maksimal 2 MB.')
      return
    }
    setDocUploading(true)
    try {
      const uploaded = await uploadDocFile(projectId, file)
      commitBlocksChange(
        docBlocks.map((b) => (b.id === targetId ? { ...b, imageUrl: uploaded.url } : b)),
      )
    } catch (err) {
      setNotice(
        `Gagal mengunggah gambar: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
      )
    } finally {
      setDocUploading(false)
    }
  }

  // Unggah berkas untuk blok `file` pada tab Doc.
  const handleDocFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const targetId = docFileTarget
    setDocFileTarget(null)
    if (!file || !targetId || !projectId) return
    if (file.size > 5 * 1024 * 1024) {
      setNotice('Ukuran berkas maksimal 5 MB.')
      return
    }
    setDocUploading(true)
    try {
      const uploaded = await uploadDocFile(projectId, file)
      commitBlocksChange(
        docBlocks.map((b) =>
          b.id === targetId
            ? {
                ...b,
                fileData: {
                  name: uploaded.name,
                  size: uploaded.size,
                  icon: (uploaded.name.split('.').pop() || 'F').charAt(0).toUpperCase(),
                  path: uploaded.url,
                },
              }
            : b,
        ),
      )
    } catch (err) {
      setNotice(
        `Gagal mengunggah berkas: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
      )
    } finally {
      setDocUploading(false)
    }
  }

  // Blok Doc menyimpan path Storage; URL bertanda tangan dibuat sekali per path.
  useEffect(() => {
    const paths = new Set<string>()
    for (const b of docBlocks) {
      if (b.type === 'image' && b.imageUrl && !/^(https?:|data:)/.test(b.imageUrl)) {
        paths.add(b.imageUrl)
      }
      if (b.type === 'file' && b.fileData?.path) paths.add(b.fileData.path)
    }
    if (paths.size === 0) return

    let alive = true
    ;(async () => {
      const entries = await Promise.all(
        [...paths].map(async (path) => [path, await getDocFileUrl(path)] as const),
      )
      if (!alive) return
      setDocFileUrls((prev) => {
        const next = { ...prev }
        for (const [path, url] of entries) {
          if (url) next[path] = url
        }
        return next
      })
    })()
    return () => {
      alive = false
    }
  }, [docBlocks])

  const handleUndo = () => {
    if (!canUndo) return
    const nextIdx = historyIndex - 1
    setHistoryIndex(nextIdx)
    setDocBlocks(history[nextIdx])
  }

  const handleRedo = () => {
    if (!canRedo) return
    const nextIdx = historyIndex + 1
    setHistoryIndex(nextIdx)
    setDocBlocks(history[nextIdx])
  }

  // Shortcut keyboard: Ctrl/Cmd+Z = undo, Ctrl+Shift+Z / Ctrl+Y = redo
  // (sama seperti tombol Undo/Redo di toolbar).
  useEffect(() => {
    if (activeTab !== 'Doc') return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        handleUndo()
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeTab, handleUndo, handleRedo])

  // Blok aktif ditandai lewat POSISI (index), bukan id — supaya tetap benar walau
  // ada blok dengan id kembar (data lama), dan styling hanya mengubah satu blok.
  const activeIndex = docBlocks.length ? Math.min(activeBlockIndex, docBlocks.length - 1) : 0
  const activeBlock = docBlocks[activeIndex]

  const textStyleOptions: {
    type: TextStyleType
    short: string
    label: string
    description: string
  }[] = [
    { type: 'normal', short: 'T', label: 'Normal Text', description: 'Normal Text' },
    { type: 'h1', short: 'H1', label: 'Large Title', description: 'Large Title' },
    { type: 'h2', short: 'H2', label: 'Medium Text', description: 'Medium Text' },
    { type: 'h3', short: 'H3', label: 'Small Text', description: 'Small Text' },
    { type: 'quote', short: '<>', label: 'Quote', description: 'Quote' },
  ]

  const currentTextStyle: TextStyleType =
    activeBlock?.type === 'h1'
      ? 'h1'
      : activeBlock?.type === 'h2'
      ? 'h2'
      : activeBlock?.type === 'h3'
      ? 'h3'
      : activeBlock?.type === 'quote'
      ? 'quote'
      : 'normal'

  // Ambil seleksi teks yang sedang aktif (dipanggil saat mouse ditekan pada tombol
  // toolbar, sebelum fokus pindah dari textarea) supaya ukuran font hanya mengubah
  // teks yang di-blok.
  const captureSelectionFromFocus = () => {
    const el = document.activeElement
    if (!(el instanceof HTMLTextAreaElement) || el.dataset.blockIndex === undefined) {
      selectionRef.current = null
      return
    }
    const idx = Number(el.dataset.blockIndex)
    if (Number.isNaN(idx)) return
    setActiveBlockIndex(idx)
    selectionRef.current = {
      index: idx,
      start: el.selectionStart ?? 0,
      end: el.selectionEnd ?? 0,
    }
  }

  const applyTextStyle = (style: TextStyleType) => {
    const newType: BlockType =
      style === 'h1'
        ? 'h1'
        : style === 'h2'
        ? 'h2'
        : style === 'h3'
        ? 'h3'
        : style === 'quote'
        ? 'quote'
        : 'paragraph'

    // Kalau ada teks yang di-blok (diseleksi), ubah HANYA bagian itu:
    // blok dipecah jadi [sebelum] + [bagian terpilih] + [sesudah].
    const sel = selectionRef.current
    const target = sel ? docBlocks[sel.index] : undefined
    const canSplit =
      !!sel && !!target && sel.start < sel.end && sel.end <= (target.content?.length ?? 0)

    let updated: DocBlock[]
    if (canSplit && sel && target) {
      const before = target.content.slice(0, sel.start)
      const mid = target.content.slice(sel.start, sel.end)
      const after = target.content.slice(sel.end)
      // Tiap pecahan dapat id baru supaya tidak ada id kembar.
      const part = (content: string, type: BlockType): DocBlock => ({
        ...target,
        id: newBlockId(),
        content,
        type,
      })
      const parts: DocBlock[] = []
      if (before) parts.push(part(before, target.type))
      parts.push(part(mid, newType))
      if (after) parts.push(part(after, target.type))
      updated = docBlocks.flatMap((b, i) => (i === sel.index ? parts : [b]))
    } else {
      const idx = sel?.index ?? activeIndex
      updated = docBlocks.map((b, i) => (i === idx ? { ...b, type: newType } : b))
    }

    commitBlocksChange(updated)
    selectionRef.current = null
    setShowTextStyleDropdown(false)
  }

  // Terapkan pilihan dari slash menu ke blok tertentu (menghapus "/query" yang diketik).
  const applySlashStyle = (blockId: string, style: TextStyleType) => {
    const newType: BlockType =
      style === 'h1'
        ? 'h1'
        : style === 'h2'
        ? 'h2'
        : style === 'h3'
        ? 'h3'
        : style === 'quote'
        ? 'quote'
        : 'paragraph'
    const updated = docBlocks.map((b) =>
      b.id === blockId ? { ...b, type: newType, content: '' } : b
    )
    commitBlocksChange(updated)
    setSlashMenuBlock(null)
    setSlashQuery('')
  }

  // Saat pengguna mengetik di blok teks: buka/tutup slash menu berdasarkan awalan "/".
  const handleBlockTextChange = (index: number, blockId: string, value: string) => {
    updateBlockContent(blockId, value)
    if (value.startsWith('/')) {
      setSlashMenuBlock(blockId)
      setSlashQuery(value.slice(1))
      setActiveBlockIndex(index)
    } else if (slashMenuBlock === blockId) {
      setSlashMenuBlock(null)
      setSlashQuery('')
    }
  }

  const applyAlignment = (align: 'left' | 'center' | 'right' | 'justify') => {
    const updated = docBlocks.map((b, i) => {
      if (i !== activeIndex) return b
      return { ...b, align }
    })
    commitBlocksChange(updated)
    setShowAlignMenu(false)
  }

  const toggleStyle = (styleKey: keyof NonNullable<DocBlock['styles']>, value?: any) => {
    const updated = docBlocks.map((b, i) => {
      if (i !== activeIndex) return b
      const curStyles = b.styles || {}
      const nextStyles = { ...curStyles }
      if (typeof value !== 'undefined') {
        ;(nextStyles as any)[styleKey] = curStyles[styleKey] === value ? undefined : value
      } else {
        ;(nextStyles as any)[styleKey] = !curStyles[styleKey]
      }
      return { ...b, styles: nextStyles }
    })
    commitBlocksChange(updated)
  }

  const applyListType = (type: 'bullet-list' | 'numbered-list' | 'checklist') => {
    const updated = docBlocks.map((b, i): DocBlock => {
      if (i !== activeIndex) return b
      if (b.type === type) return { ...b, type: 'paragraph' as BlockType, items: undefined }
      const existingItems =
        b.items ||
        (b.content
          ? b.content
              .split('\n')
              .filter(Boolean)
              .map((txt, i) => ({ id: `it-${Date.now()}-${i}`, text: txt, checked: false }))
          : [
              { id: `it-${Date.now()}-1`, text: '', checked: false },
            ])
      return { ...b, type, items: existingItems }
    })
    commitBlocksChange(updated)
  }

  const insertMention = (member: (typeof members)[0]) => {
    const updated = docBlocks.map((b, i) => {
      if (i !== activeIndex) return b
      return { ...b, content: (b.content || '') + ` @${member.name} ` }
    })
    commitBlocksChange(updated)
    setShowMentionMenu(false)
  }

  // Mention pada KOLOM KOMENTAR. Tab "I got a mention" membaca tabel `comments`,
  // sedangkan tombol @ di atas menyisipkan teks ke blok dokumen (tabel `docs`)
  // sehingga tidak pernah muncul sebagai notifikasi. Karena itu komentar butuh
  // tombol mention sendiri. Teks disisipkan pada posisi kursor.
  const insertCommentMention = (member: (typeof members)[0]) => {
    const token = `@${member.name} `
    const el = commentInputRef.current
    setShowCommentMention(false)

    if (!el) {
      setDetailComment((v) => (v ? `${v} ${token}` : token))
      return
    }

    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? el.value.length
    const before = el.value.slice(0, start)
    const after = el.value.slice(end)
    const prefix = before.length > 0 && !/\s$/.test(before) ? ' ' : ''
    const inserted = `${prefix}${token}`
    setDetailComment(`${before}${inserted}${after}`)

    // Kembalikan fokus + posisi kursor setelah React menulis nilai baru.
    requestAnimationFrame(() => {
      const caret = before.length + inserted.length
      el.focus()
      el.setSelectionRange(caret, caret)
    })
  }

  const insertNewBlock = (type: BlockType) => {
    let newBlock: DocBlock
    const id = newBlockId()
    switch (type) {
      case 'h1':
        newBlock = { id, type: 'h1', content: 'Judul Baru', align: 'left', styles: {} }
        break
      case 'h2':
        newBlock = { id, type: 'h2', content: 'Subjudul Baru', align: 'left', styles: {} }
        break
      case 'h3':
        newBlock = { id, type: 'h3', content: 'Heading Bagian', align: 'left', styles: {} }
        break
      case 'quote':
        newBlock = {
          id,
          type: 'quote',
          content: 'Kutipan penting atau instruksi langsung dari klien.',
          align: 'left',
          styles: {},
        }
        break
      case 'bullet-list':
        newBlock = {
          id,
          type: 'bullet-list',
          content: '',
          items: [
            { id: `it-${Date.now()}-1`, text: '' },
          ],
        }
        break
      case 'numbered-list':
        newBlock = {
          id,
          type: 'numbered-list',
          content: '',
          items: [
            { id: `it-${Date.now()}-1`, text: '' },
          ],
        }
        break
      case 'checklist':
        newBlock = {
          id,
          type: 'checklist',
          content: '',
          items: [
            { id: `it-${Date.now()}-1`, text: '', checked: false },
          ],
        }
        break
      case 'file':
        newBlock = {
          id,
          type: 'file',
          content: '',
          fileData: {
            name: 'Dokumen baru',
            size: '',
            icon: 'F',
          },
        }
        break
      case 'image':
        newBlock = {
          id,
          type: 'image',
          content: '',
          imageUrl: '',
        }
        break
      case 'divider':
        newBlock = { id, type: 'divider', content: '' }
        break
      case 'paragraph':
      default:
        newBlock = {
          id,
          type: 'paragraph',
          content: '',
          align: 'left',
          styles: {},
        }
        break
    }
    commitBlocksChange([...docBlocks, newBlock])
    setActiveBlockIndex(docBlocks.length)
    setFocusBlockId(newBlock.id)
    setShowAddMenu(false)
  }

  const deleteBlock = (index: number) => {
    if (docBlocks.length <= 1) {
      setNotice('Dokumen minimal memiliki satu blok konten.')
      return
    }
    const updated = docBlocks.filter((_, i) => i !== index)
    commitBlocksChange(updated)
    if (index === activeIndex) setActiveBlockIndex(Math.max(0, index - 1))
  }

  const updateBlockContent = (blockId: string, content: string) => {
    const updated = docBlocks.map((b) => (b.id === blockId ? { ...b, content } : b))
    commitBlocksChange(updated)
  }

  const updateListItem = (blockId: string, itemId: string, text: string) => {
    const updated = docBlocks.map((b) => {
      if (b.id !== blockId || !b.items) return b
      return {
        ...b,
        items: b.items.map((it) => (it.id === itemId ? { ...it, text } : it)),
      }
    })
    commitBlocksChange(updated)
  }

  const toggleChecklistItem = (blockId: string, itemId: string) => {
    const updated = docBlocks.map((b) => {
      if (b.id !== blockId || !b.items) return b
      return {
        ...b,
        items: b.items.map((it) => (it.id === itemId ? { ...it, checked: !it.checked } : it)),
      }
    })
    commitBlocksChange(updated)
  }

  const addListItem = (blockId: string) => {
    const updated = docBlocks.map((b) => {
      if (b.id !== blockId) return b
      const items = b.items || []
      return {
        ...b,
        items: [...items, { id: `it-${Date.now()}`, text: 'Item baru...', checked: false }],
      }
    })
    commitBlocksChange(updated)
  }

  const getBlockStyleClasses = (block: DocBlock) => {
    const classes: string[] = []
    switch (block.type) {
      case 'h1':
        classes.push('text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug')
        break
      case 'h2':
        classes.push('text-xl sm:text-2xl font-bold text-white tracking-normal leading-snug')
        break
      case 'h3':
        classes.push('text-base sm:text-lg font-semibold text-neutral-200 leading-normal')
        break
      case 'quote':
        classes.push(
          'text-sm sm:text-base italic text-neutral-300 pl-4 py-2.5 border-l-4 border-blue-500 bg-[#16171b]/80 rounded-r-lg leading-relaxed shadow-sm'
        )
        break
      default:
        classes.push('text-sm text-neutral-300 leading-relaxed font-normal')
        break
    }
    if (block.align === 'center') classes.push('text-center')
    else if (block.align === 'right') classes.push('text-right')
    else if (block.align === 'justify') classes.push('text-justify')
    else classes.push('text-left')

    if (block.styles?.bold) classes.push('font-bold')
    if (block.styles?.italic) classes.push('italic')
    if (block.styles?.underline) classes.push('underline underline-offset-4')
    if (block.styles?.strikethrough) classes.push('line-through')
    if (block.styles?.color) classes.push(block.styles.color)
    if (block.styles?.bg) classes.push(`${block.styles.bg} px-1.5 py-0.5 rounded`)

    return classes.join(' ')
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden w-full bg-[#111214] text-white flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Top Header Bar */}
      <header className="w-full h-16 shrink-0 bg-[#111214] border-b border-neutral-800/80 px-6 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <Link href="/home" className="inline-flex items-center gap-2.5">
            <Image
              src="/images/logo/logo.png"
              alt="INVISUAL Logo"
              width={28}
              height={28}
              priority
              className="w-7 h-7 object-contain"
            />
            <span className="font-bold text-neutral-400 tracking-wider text-sm hover:text-white transition">
              INVISUAL
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-4 text-neutral-400">
          <button
            type="button"
            onClick={() => setShowNotifications(true)}
            className="p-2 hover:text-white hover:bg-neutral-800/60 rounded-lg transition cursor-pointer"
            aria-label="Notifications"
          >
            <Bell size={18} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={() =>
              router.push(
                `/project/${slugify(scopeTitle)}/${slugify(cardTitle)}/members`,
              )
            }
            className="p-2 hover:text-white hover:bg-neutral-800/60 rounded-lg transition cursor-pointer"
            aria-label="Anggota project"
          >
            <Users size={18} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('Main Table')
              setShowSearchInput(true)
            }}
            className="p-2 hover:text-white hover:bg-neutral-800/60 rounded-lg transition cursor-pointer"
            aria-label="Search"
          >
            <Search size={18} strokeWidth={1.8} />
          </button>
          {/* Profile Avatar & menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsUserMenuOpen((v) => !v)}
              className="w-8 h-8 rounded-full overflow-hidden border border-neutral-600/70 ml-1 hover:border-neutral-400 transition shrink-0 bg-neutral-800 flex items-center justify-center text-xs font-semibold text-neutral-200 cursor-pointer"
              aria-label="User menu"
            >
              {me.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={me.avatar} alt={me.name || 'User'} className="w-full h-full object-cover" />
              ) : (
                <span>{(me.name || '?').charAt(0).toUpperCase()}</span>
              )}
            </button>
            {isUserMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsUserMenuOpen(false)} />
                <div className="absolute right-0 top-11 w-52 bg-[#1b1c20] border border-neutral-800/90 rounded-2xl p-3 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex flex-col items-center text-center p-2 pb-3 border-b border-neutral-800/80">
                    <div className="w-12 h-12 rounded-full border border-neutral-600 overflow-hidden bg-neutral-800 flex items-center justify-center mb-2">
                      {me.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={me.avatar} alt={me.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-base font-bold text-neutral-300">
                          {(me.name || '?').charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-white tracking-tight">
                      {me.name || 'Pengguna'}
                    </p>
                  </div>
                  <div className="pt-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsUserMenuOpen(false)
                        router.push('/profile')
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-300 hover:text-white hover:bg-neutral-800/60 transition cursor-pointer text-left"
                    >
                      <UserIcon size={15} />
                      <span>Profile Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setIsUserMenuOpen(false)
                        await signOut()
                        router.push('/signin')
                        router.refresh()
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-red-400 hover:bg-red-500/10 transition cursor-pointer text-left"
                    >
                      <LogOut size={15} />
                      <span>Log out</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Layout: Left Sidebar + Content.
          Di layar besar tinggi dikunci (h-screen) dan hanya <main> yang
          menggulir, sehingga sidebar kiri tetap di tempat — sama seperti Home. */}
      <div className="flex-1 flex flex-col lg:flex-row lg:min-h-0">
        {/* Left Sidebar.
            `lg:sticky lg:top-16` + tinggi tetap: sidebar menempel di bawah header
            dan punya scroll sendiri. Dua lapis pengaman — kalau konten hanya
            digulir di <main> (h-screen), sticky tidak berpengaruh; kalau halaman
            yang menggulir, sidebar tetap diam. */}
        <aside className="w-full lg:w-64 bg-[#111214] border-r border-neutral-800/80 p-4 lg:sticky lg:top-16 lg:h-[calc(100dvh-4rem)] lg:self-start lg:overflow-y-auto lg:overflow-x-hidden lg:overscroll-contain flex flex-col justify-between shrink-0">
          <div className="space-y-6">
            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setActiveNav('Home')
                  router.push('/home')
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  activeNav === 'Home'
                    ? 'text-white'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
                }`}
              >
                <Home size={18} strokeWidth={1.8} />
                <span>Home</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFavorites((v) => !v)}
                className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  activeNav === 'Favorites'
                    ? 'text-white'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/40'
                }`}
                aria-expanded={showFavorites}
              >
                <span>Favorites</span>
                <ChevronDown
                  size={15}
                  strokeWidth={1.8}
                  className={`transition-transform ${showFavorites ? '' : '-rotate-90'}`}
                />
              </button>

              {showFavorites && (
                <div className="pl-3 space-y-0.5">
                  {favorites.length === 0 ? (
                    <p className="px-4 py-1.5 text-xs text-neutral-600">
                      Belum ada favorit. Klik bintang pada proyek.
                    </p>
                  ) : (
                    favorites.map((f) => (
                      <Link
                        key={f.id}
                        href={`/project/${slugify(f.scope)}/${slugify(f.name)}`}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs transition ${
                          f.id === projectId
                            ? 'bg-neutral-800/60 text-white'
                            : 'text-neutral-300 hover:text-white hover:bg-neutral-800/40'
                        }`}
                      >
                        <Star size={13} fill="currentColor" className="text-yellow-400 shrink-0" />
                        <span className="truncate">{f.name}</span>
                        <span className="ml-auto text-[10px] text-neutral-500 shrink-0">
                          {f.scope ?? ''}
                        </span>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </nav>

            <div className="pt-2">
              <div className="flex items-center justify-between text-neutral-400 px-2 mb-3">
                <span className="text-sm font-medium text-neutral-300">Workspaces</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="hover:text-white transition cursor-pointer p-1"
                    aria-label="Workspace options"
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  <button
                    type="button"
                    className="hover:text-white transition cursor-pointer p-1"
                    aria-label="Search workspace"
                  >
                    <Search size={15} />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <button
                    ref={workspaceTriggerRef}
                    type="button"
                    onClick={() => {
                      if (showWorkspaceMenu) {
                        setShowWorkspaceMenu(false)
                        setWorkspaceAnchor(null)
                        return
                      }
                      const rect = workspaceTriggerRef.current?.getBoundingClientRect()
                      if (rect) {
                        const width = Math.min(286, window.innerWidth - 16)
                        setWorkspaceAnchor({
                          top: Math.min(rect.bottom + 6, window.innerHeight - 16),
                          left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
                        })
                      }
                      setShowWorkspaceMenu(true)
                    }}
                    aria-expanded={showWorkspaceMenu}
                    className="w-full flex items-center justify-between bg-[#191a1e] border border-neutral-700/80 rounded-xl px-3 py-2 text-sm cursor-pointer hover:border-neutral-600 transition"
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      {selectedWorkspace ? (
                        <>
                          <span className="w-5 h-5 rounded bg-fuchsia-500 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {selectedWorkspace.charAt(0).toUpperCase()}
                          </span>
                          <span className="text-xs font-semibold text-white truncate">
                            {selectedWorkspace}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-neutral-500 truncate">
                          {/* Sedang berada di dalam sebuah project berarti pengguna
                              tergabung di suatu workspace. Daftar nama workspace baru
                              terbaca setelah migrasi 20261202000000 dijalankan. */}
                          Semua workspace
                        </span>
                      )}
                    </div>
                    <ChevronDown size={15} className="text-neutral-400 shrink-0" />
                  </button>

                  {showWorkspaceMenu &&
                    workspaceAnchor &&
                    createPortal(
                      <>
                        <div
                          className="fixed inset-0 z-[130]"
                          onClick={() => {
                            setShowWorkspaceMenu(false)
                            setWorkspaceAnchor(null)
                          }}
                        />
                        <div
                          className="fixed z-[131] bg-[#191a1e] border border-neutral-700/80 rounded-xl shadow-2xl p-2.5 animate-in fade-in zoom-in-95 duration-100"
                          style={{
                            top: workspaceAnchor.top,
                            left: workspaceAnchor.left,
                            width: Math.min(286, typeof window === 'undefined' ? 286 : window.innerWidth - 16),
                          }}
                        >
                          {/* Search */}
                          <div className="flex items-center gap-2 px-3 h-9 rounded-lg border border-neutral-700 bg-[#111214]">
                            <Search size={15} className="text-neutral-400 shrink-0" />
                            <input
                              type="text"
                              autoFocus
                              value={workspaceSearch}
                              onChange={(e) => setWorkspaceSearch(e.target.value)}
                              placeholder="Search for a workspace"
                              className="bg-transparent text-sm text-white placeholder:text-neutral-500 outline-none w-full"
                            />
                          </div>

                          {/* Recent workspace */}
                          <p className="text-xs font-semibold text-neutral-300 mt-3 mb-1 px-1">
                            Recent workspace
                          </p>
                          <div className="space-y-0.5 max-h-48 overflow-y-auto">
                            {workspaces
                              .filter((ws) =>
                                ws.name.toLowerCase().includes(workspaceSearch.toLowerCase())
                              )
                              .map((ws) => (
                                <button
                                  key={ws.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedWorkspace(ws.name)
                                    setShowWorkspaceMenu(false)
                                    setWorkspaceAnchor(null)
                                    setWorkspaceSearch('')
                                  }}
                                  className={`w-full text-left px-3 py-2 rounded-lg text-sm transition cursor-pointer ${
                                    ws.name === selectedWorkspace
                                      ? 'bg-blue-600 text-white font-semibold'
                                      : 'text-neutral-200 hover:bg-neutral-800'
                                  }`}
                                >
                                  {ws.name}
                                </button>
                              ))}
                            {workspaces.filter((ws) =>
                              ws.name.toLowerCase().includes(workspaceSearch.toLowerCase())
                            ).length === 0 && (
                              <p className="px-3 py-2 text-xs text-neutral-500">
                                Workspace tidak ditemukan.
                              </p>
                            )}
                          </div>

                          {/* Footer */}
                          <div className="flex items-center justify-between gap-1 mt-1.5 pt-2 border-t border-neutral-800">
                            {canManageWorkspace ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowWorkspaceMenu(false)
                                  setWorkspaceAnchor(null)
                                  setNewWorkspaceName('')
                                  setShowAddWorkspaceModal(true)
                                }}
                                className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-neutral-300 hover:text-white hover:bg-neutral-800 transition cursor-pointer whitespace-nowrap"
                              >
                                <Plus size={14} className="shrink-0" />
                                <span>Add Workspace</span>
                              </button>
                            ) : (
                              <span
                                className="px-2 py-1.5 text-[11px] text-neutral-600 whitespace-nowrap"
                                title="Hanya Project Manager yang dapat membuat atau mengubah workspace"
                              >
                                Hanya PM
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setShowWorkspaceMenu(false)
                                setWorkspaceAnchor(null)
                                router.push('/home')
                              }}
                              className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-neutral-300 hover:text-white hover:bg-neutral-800 transition cursor-pointer whitespace-nowrap"
                            >
                              <LayoutGrid size={13} className="shrink-0" />
                              <span>Browse All</span>
                            </button>
                          </div>
                        </div>
                      </>,
                      document.body,
                    )}
                </div>
                {canManageWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewWorkspaceName('')
                      setShowAddWorkspaceModal(true)
                    }}
                    className="w-9 h-9 rounded-xl bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shrink-0 transition shadow-sm cursor-pointer"
                    aria-label="Add workspace"
                    title="Tambah workspace (Project Manager)"
                  >
                    <Plus size={18} strokeWidth={2.5} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Pane */}
        <main className="flex-1 lg:min-h-0 p-4 lg:p-6 overflow-y-auto bg-[#0d0e11] relative">
          {/* Outer Rounded Board Card */}
          <div className="w-full bg-[#141517] border border-neutral-800/80 rounded-2xl p-6 lg:p-8 min-h-[calc(100vh-7rem)] flex flex-col shadow-2xl">
            {/* Breadcrumb Header */}
            <div className="flex items-center gap-3 mb-6">
              <button
                type="button"
                onClick={handleBack}
                className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800/60 transition cursor-pointer"
                aria-label="Kembali"
                title="Kembali"
              >
                <ArrowLeft size={20} strokeWidth={2} />
              </button>
              <div className="flex items-center gap-2 text-xl font-normal">
                <span className="text-neutral-400">{scopeTitle}</span>
                <span className="text-neutral-600">/</span>
                <span className="text-white font-bold tracking-tight">{cardTitle}</span>
                {!permissions.loading && permissions.role && (
                  <span
                    className={`ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide border ${
                      permissions.isManager
                        ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                        : 'bg-neutral-700/40 text-neutral-300 border-neutral-600/60'
                    }`}
                    title={`Peran Anda pada project ini: ${roleLabel(permissions.role)}`}
                  >
                    {permissions.isManager ? <ShieldCheck size={11} /> : <UserIcon size={11} />}
                    {roleLabel(permissions.role)}
                  </span>
                )}
                {/* Bintangi project ini (masuk ke Favorites) */}
                <button
                  type="button"
                  onClick={handleToggleFavorite}
                  disabled={!projectId || favoriteBusy}
                  className={`ml-1 p-1.5 rounded-lg transition cursor-pointer disabled:opacity-50 disabled:cursor-wait ${
                    isFavorite
                      ? 'text-yellow-400 hover:bg-yellow-400/10'
                      : 'text-neutral-500 hover:text-yellow-400 hover:bg-neutral-800/60'
                  }`}
                  aria-pressed={isFavorite}
                  aria-label={isFavorite ? 'Hapus dari favorit' : 'Jadikan favorit'}
                  title={isFavorite ? 'Hapus dari favorit' : 'Jadikan favorit'}
                >
                  <Star size={16} strokeWidth={1.8} fill={isFavorite ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>

            {loadingBoard && (
              <div className="mb-4 flex items-center gap-2 text-sm text-neutral-400">
                <Loader2 size={15} className="animate-spin" /> Memuat board…
              </div>
            )}

            {boardError && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p>{boardError}</p>
                  <button
                    type="button"
                    onClick={() => router.push('/home')}
                    className="mt-2 text-xs font-semibold text-red-200 underline hover:text-white"
                  >
                    Kembali ke Home
                  </button>
                </div>
              </div>
            )}

            {/* View Tabs */}
            <div className="flex items-center justify-between border-b border-neutral-800/80 mb-6">
              <div className="flex items-center gap-6">
                {/* Main Table Tab */}
                <button
                  type="button"
                  onClick={() => setActiveTab('Main Table')}
                  className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition cursor-pointer ${
                    activeTab === 'Main Table'
                      ? 'border-white text-white font-semibold'
                      : 'border-transparent text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <span>Main Table</span>
                  {activeTab === 'Main Table' && (
                    <MoreHorizontal size={14} className="text-neutral-500" />
                  )}
                </button>

                {/* Calendar Tab */}
                <button
                  type="button"
                  onClick={() => setActiveTab('Calendar')}
                  className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition cursor-pointer ${
                    activeTab === 'Calendar'
                      ? 'border-white text-white font-semibold'
                      : 'border-transparent text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <span>Calendar</span>
                  {activeTab === 'Calendar' && (
                    <MoreHorizontal size={14} className="text-neutral-500" />
                  )}
                </button>

                {/* Doc Tab */}
                <button
                  type="button"
                  onClick={() => setActiveTab('Doc')}
                  className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition cursor-pointer ${
                    activeTab === 'Doc'
                      ? 'border-white text-white font-semibold'
                      : 'border-transparent text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <span>Doc</span>
                  {activeTab === 'Doc' && (
                    <MoreHorizontal size={14} className="text-neutral-500" />
                  )}
                </button>

                {/* Kanban Tab */}
                <button
                  type="button"
                  onClick={() => setActiveTab('Kanban')}
                  className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition cursor-pointer ${
                    activeTab === 'Kanban'
                      ? 'border-white text-white font-semibold'
                      : 'border-transparent text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <span>Kanban</span>
                  {activeTab === 'Kanban' && (
                    <MoreHorizontal size={14} className="text-neutral-500" />
                  )}
                </button>

                {/* Custom view tabs */}
                {customViews.map((cv) => (
                  <button
                    key={cv.id}
                    type="button"
                    onClick={() => setActiveTab(cv.name)}
                    className={`flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition cursor-pointer ${
                      activeTab === cv.name
                        ? 'border-white text-white font-semibold'
                        : 'border-transparent text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    <span>{cv.name}</span>
                    {activeTab === cv.name && (
                      <MoreHorizontal size={14} className="text-neutral-500" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* TAB 1: MAIN TABLE */}
            {activeTab === 'Main Table' && (
              <>
                {/* Input tersembunyi untuk "Unggah berkas" pada kolom Files */}
                <input
                  ref={quickFileRef}
                  type="file"
                  onChange={handleQuickFilePick}
                  className="hidden"
                />
                {/* Action Toolbar for Main Table */}
                <div className="flex flex-wrap items-center gap-3 mb-6">
                  {/* + New item — hanya Project Manager (UC-03) */}
                  {can.createTasks && (
                    <div className="inline-flex rounded-md shadow-sm">
                      <button
                        type="button"
                        onClick={() => openNewItemModal()}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-xs font-semibold rounded-l-md transition cursor-pointer"
                      >
                        <Plus size={14} strokeWidth={2.5} />
                        <span>New item</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewItemModal()}
                        className="inline-flex items-center px-1.5 h-8 bg-blue-600 hover:bg-blue-500 border-l border-blue-700 active:scale-95 text-white text-xs rounded-r-md transition cursor-pointer"
                        aria-label="More new item options"
                      >
                        <ChevronDown size={14} />
                      </button>
                    </div>
                  )}

                  {/* Search Input / Toggle */}
                  <div className="relative">
                    {showSearchInput ? (
                      <div className="relative flex items-center">
                        <Search
                          size={14}
                          className="absolute left-2.5 text-neutral-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search tasks..."
                          autoFocus
                          className="h-8 pl-8 pr-7 bg-[#191a1e] border border-blue-500/70 rounded-md text-xs text-white placeholder:text-neutral-500 focus:outline-none w-48 sm:w-60 transition"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="absolute right-2 text-neutral-400 hover:text-white"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowSearchInput(true)}
                        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs transition cursor-pointer ${
                          searchQuery
                            ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                            : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
                        }`}
                      >
                        <Search size={14} />
                        <span>{searchQuery ? `"${searchQuery}"` : 'Search'}</span>
                      </button>
                    )}
                  </div>

                  {/* Person Filter Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowPersonFilterMenu(!showPersonFilterMenu)}
                      className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs transition cursor-pointer ${
                        personFilter !== 'all'
                          ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                          : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
                      }`}
                    >
                      <UserIcon size={14} />
                      <span>{personFilter === 'all' ? 'Person' : personFilter}</span>
                      <ChevronDown size={12} className="text-neutral-400" />
                    </button>

                    {showPersonFilterMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowPersonFilterMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-52 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                          <div className="px-2.5 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80">
                            Filter by Assignee
                          </div>
                          <div className="space-y-0.5 mt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setPersonFilter('all')
                                setShowPersonFilterMenu(false)
                              }}
                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                personFilter === 'all'
                                  ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                  : 'text-neutral-300 hover:bg-neutral-800'
                              }`}
                            >
                              <span>All Members</span>
                              {personFilter === 'all' && <Check size={14} />}
                            </button>
                            {members.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setPersonFilter(m.name)
                                  setShowPersonFilterMenu(false)
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                  personFilter === m.name
                                    ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                    : 'text-neutral-300 hover:bg-neutral-800'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <div className="w-5 h-5 rounded-full overflow-hidden border border-neutral-700 shrink-0">
                                    <PersonAvatar name={m.name} avatar={m.avatar} size={20} />
                                  </div>
                                  <span>{m.name}</span>
                                </div>
                                {personFilter === m.name && <Check size={14} />}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Status Filter Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowStatusFilterMenu(!showStatusFilterMenu)}
                      className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs transition cursor-pointer ${
                        statusFilter !== 'all'
                          ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                          : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
                      }`}
                    >
                      <Filter size={14} />
                      <span>{statusFilter === 'all' ? 'Filter' : statusFilter}</span>
                      <ChevronDown size={12} className="text-neutral-400" />
                    </button>

                    {showStatusFilterMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowStatusFilterMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-48 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                          <div className="px-2.5 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80">
                            Filter by Status
                          </div>
                          <div className="space-y-0.5 mt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setStatusFilter('all')
                                setShowStatusFilterMenu(false)
                              }}
                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                statusFilter === 'all'
                                  ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                  : 'text-neutral-300 hover:bg-neutral-800'
                              }`}
                            >
                              <span>All Statuses</span>
                              {statusFilter === 'all' && <Check size={14} />}
                            </button>
                            {statusList.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() => {
                                  setStatusFilter(s.label)
                                  setShowStatusFilterMenu(false)
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                  statusFilter === s.label
                                    ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                    : 'text-neutral-300 hover:bg-neutral-800'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full"
                                    style={{ backgroundColor: s.colorCode }}
                                  />
                                  <span>{s.label}</span>
                                </div>
                                {statusFilter === s.label && <Check size={14} />}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Sort Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowSortMenu(!showSortMenu)}
                      className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs transition cursor-pointer ${
                        sortOption !== 'none'
                          ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                          : 'text-neutral-300 hover:text-white hover:bg-neutral-800/60'
                      }`}
                    >
                      <ArrowUpDown size={14} />
                      <span>Sort</span>
                    </button>

                    {showSortMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowSortMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-48 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                          <div className="px-2.5 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80">
                            Sort By
                          </div>
                          <div className="space-y-0.5 mt-1">
                            {[
                              { id: 'none', label: 'Default Order' },
                              { id: 'name-asc', label: 'Name (A to Z)' },
                              { id: 'name-desc', label: 'Name (Z to A)' },
                              { id: 'date-asc', label: 'Date (Earliest)' },
                              { id: 'date-desc', label: 'Date (Latest)' },
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setSortOption(opt.id as any)
                                  setShowSortMenu(false)
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                  sortOption === opt.id
                                    ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                    : 'text-neutral-300 hover:bg-neutral-800'
                                }`}
                              >
                                <span>{opt.label}</span>
                                {sortOption === opt.id && <Check size={14} />}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* More Table Options Menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowMoreTableMenu(!showMoreTableMenu)}
                      className="inline-flex items-center justify-center h-8 w-8 text-neutral-400 hover:text-white hover:bg-neutral-800/60 rounded-md text-xs transition cursor-pointer"
                      aria-label="More actions"
                    >
                      <MoreHorizontal size={16} />
                    </button>

                    {showMoreTableMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowMoreTableMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-52 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                          <button
                            type="button"
                            onClick={expandAllGroups}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                          >
                            <ChevronDown size={14} />
                            <span>Expand All Groups</span>
                          </button>
                          <button
                            type="button"
                            onClick={collapseAllGroups}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                          >
                            <ChevronRight size={14} />
                            <span>Collapse All Groups</span>
                          </button>
                          {can.manageGroups && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreTableMenu(false)
                                setNewGroupName('')
                                setNewGroupColor('#6c7ff5')
                                setShowAddGroupModal(true)
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <Plus size={14} />
                              <span>Add New Group</span>
                            </button>
                          )}
                          <div className="w-full h-px bg-neutral-800 my-1" />
                          <button
                            type="button"
                            onClick={exportToCSV}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                          >
                            <Download size={14} />
                            <span>Export Table to CSV</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Reset Filters button if active */}
                  {(personFilter !== 'all' || statusFilter !== 'all' || sortOption !== 'none' || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPersonFilter('all')
                        setStatusFilter('all')
                        setSortOption('none')
                        setSearchQuery('')
                        setShowSearchInput(false)
                      }}
                      className="text-xs text-neutral-400 hover:text-blue-400 transition cursor-pointer underline ml-auto"
                    >
                      Clear all filters
                    </button>
                  )}
                </div>

                {/* Bulk Actions Floating Bar (when tasks are checked) */}
                {selectedTasks.length > 0 && (
                  <div className="mb-4 p-2.5 px-4 bg-[#1b1d22] border border-blue-500/50 rounded-xl shadow-xl flex items-center justify-between animate-in fade-in slide-in-from-top-2 duration-150">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <span className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center text-[11px]">
                        {selectedTasks.length}
                      </span>
                      <span>Tasks selected</span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-neutral-400 mr-1">Set Status:</span>
                      {statusList.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => handleBulkSetStatus(s.label)}
                          style={{ backgroundColor: s.colorCode, color: getContrastText(s.colorCode) }}
                          className="px-2 py-1 text-[11px] font-semibold rounded hover:brightness-105 transition"
                        >
                          {s.label}
                        </button>
                      ))}

                      <div className="w-px h-4 bg-neutral-700 mx-2" />

                      {can.deleteTasks ? (
                        <button
                          type="button"
                          onClick={() => setShowBulkDeleteModal(true)}
                          className="flex items-center gap-1 px-2.5 py-1 bg-neutral-800 hover:bg-rose-900/60 text-rose-300 text-xs rounded transition cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span>Delete</span>
                        </button>
                      ) : (
                        <span
                          className="text-[11px] text-neutral-500"
                          title="Hanya Project Manager yang boleh menghapus tugas"
                        >
                          Hapus tugas: khusus Project Manager
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Peringatan migrasi: kolom meta subtask belum ada di database. */}
                {subtaskColumns && !subtaskColumns.has('status_id') && (
                  <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                    <AlertCircle size={14} className="mt-0.5 shrink-0" />
                    <span>
                      Kolom status / penanggung jawab / tenggat / prioritas pada subtask belum ada
                      di database, jadi perubahannya belum bisa disimpan. Jalankan{' '}
                      <code className="rounded bg-amber-500/15 px-1 py-0.5">
                        supabase/migrations/20261113000000_subtask_meta.sql
                      </code>{' '}
                      di Supabase → SQL Editor.
                    </span>
                  </div>
                )}

                {/* Task Groups Table Container */}
                <div className="space-y-8 flex-1">
                  {!loadingBoard && !groups.some((g) => g.items.length > 0) && (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-neutral-700/80 bg-[#191a1e] px-6 py-14 text-center">
                      <p className="text-sm text-neutral-400">
                        {groups.length === 0
                          ? 'Belum ada grup tugas di board ini.'
                          : 'Board ini masih kosong. Isi dengan contoh tugas atau buat grup sendiri.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {/* Mengisi contoh membuat grup + tugas, jadi hanya PM (UC-03). */}
                        {can.createTasks && (
                          <button
                            type="button"
                            onClick={handleFillTemplate}
                            disabled={fillingTemplate || !projectId}
                            className="inline-flex items-center gap-1.5 h-8 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed rounded-md transition cursor-pointer"
                          >
                            {fillingTemplate ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Sparkles size={14} />
                            )}
                            <span>{fillingTemplate ? 'Mengisi…' : 'Isi contoh tugas'}</span>
                          </button>
                        )}
                        {can.manageGroups && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewGroupName('')
                              setNewGroupColor('#6c7ff5')
                              setShowAddGroupModal(true)
                            }}
                            className="inline-flex items-center gap-1.5 h-8 px-4 text-xs font-semibold text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-md transition cursor-pointer"
                          >
                            <Plus size={14} strokeWidth={2.5} />
                            <span>Add New Group</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {processedGroups.map((group) => {
                    const totalItems = group.items.length || 1
                    // Rentang tanggal grup dihitung dari tugas nyata (bukan nilai statis).
                    const dateTimes = group.items
                      .map((i) => new Date(i.date).getTime())
                      .filter((n) => !Number.isNaN(n))
                    const groupDateRange = dateTimes.length
                      ? `${fromISODate(
                          localISODate(new Date(Math.min(...dateTimes))),
                        )} – ${fromISODate(
                          localISODate(new Date(Math.max(...dateTimes))),
                        )}`
                      : ''
                    // Dynamic progress bar: compute per-status counts
                    const statusCounts = statusList.map((s) => ({
                      ...s,
                      count: group.items.filter((i) => i.status === s.label).length,
                    }))

                    // Keep legacy variables for tooltip
                    const inQueueCount = group.items.filter((i) => i.status === 'In Queue').length
                    const workingCount = group.items.filter((i) => i.status === 'Working on it').length
                    const doneCount = group.items.filter((i) => i.status === 'Done').length
                    const stuckCount = group.items.filter((i) => i.status === 'Stuck').length

                    const inQueuePct = (inQueueCount / totalItems) * 100
                    const workingPct = (workingCount / totalItems) * 100
                    const donePct = (doneCount / totalItems) * 100
                    const stuckPct = (stuckCount / totalItems) * 100

                    const allGroupChecked =
                      group.items.length > 0 && group.items.every((i) => i.checked)

                    return (
                      <div key={group.id} className="space-y-2">
                        {/* Group Header Title */}
                        <div
                          onClick={() => toggleGroupCollapse(group.id)}
                          className="flex items-center gap-2 cursor-pointer select-none py-1 group/header w-fit"
                        >
                          {group.collapsed ? (
                            <ChevronUp
                              size={16}
                              className={`${group.color} transition-transform`}
                            />
                          ) : (
                            <ChevronDown
                              size={16}
                              className={`${group.color} transition-transform`}
                            />
                          )}
                          <span className={`text-sm font-semibold tracking-wide ${group.color}`}>
                            {group.title}
                          </span>
                          <span className="text-[11px] text-neutral-500 font-normal ml-1">
                            ({group.items.length})
                          </span>
                          {can.createTasks && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setNewTaskGroup(group.id)
                                setShowGroupDropdown(false)
                                setShowPersonDropdown(false)
                                setShowStatusDropdown(false)
                                setShowDateDropdown(false)
                                setShowNewItemModal(true)
                              }}
                              className="p-0.5 rounded text-neutral-500 hover:text-blue-400 hover:bg-neutral-800/60 transition cursor-pointer"
                              title="Tambah task"
                              aria-label="Tambah task"
                            >
                              <Plus size={14} strokeWidth={2.5} />
                            </button>
                          )}
                        </div>

                        {/* Table View (When Expanded) */}
                        {!group.collapsed && (
                          <div className="overflow-x-auto rounded-lg">
                            <table className="w-full text-left border-collapse border border-neutral-800/80">
                              {/* Table Column Headers */}
                              <thead>
                                <tr className="border-b border-neutral-800/80 text-xs text-neutral-400 font-normal">
                                  {/* Selection Checkbox */}
                                  <th className="w-12 px-3 py-2 text-center border-r border-neutral-800/80">
                                    <button
                                      type="button"
                                      onClick={() => toggleAllGroupTasks(group.id)}
                                      className={`w-4 h-4 rounded border flex items-center justify-center transition cursor-pointer mx-auto ${
                                        allGroupChecked
                                          ? 'bg-blue-600 border-blue-500 text-white'
                                          : 'border-neutral-600 hover:border-neutral-400'
                                      }`}
                                      title={allGroupChecked ? 'Deselect all' : 'Select all'}
                                    >
                                      {allGroupChecked && <Check size={12} strokeWidth={3} />}
                                    </button>
                                  </th>
                                  <th className="px-4 py-2 border-r border-neutral-800/80 font-normal min-w-[260px]">
                                    Item
                                  </th>
                                  <th className="w-36 px-4 py-2 border-r border-neutral-800/80 font-normal text-center">
                                    Person
                                  </th>
                                  <th className="w-44 px-4 py-2 border-r border-neutral-800/80 font-normal text-center">
                                    <div className="flex items-center justify-center gap-1.5">
                                      <span>Status</span>
                                      {can.manageLabels && (
                                        <button
                                          type="button"
                                          onClick={() => setShowManageLabels(true)}
                                          className="p-0.5 rounded text-neutral-500 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
                                          title="Atur kolom status (UC-05)"
                                          aria-label="Atur kolom status"
                                        >
                                          <Settings size={12} />
                                        </button>
                                      )}
                                    </div>
                                  </th>
                                  <th className="w-44 px-4 py-2 border-r border-neutral-800/80 font-normal text-center">
                                    Date
                                  </th>
                                  {extraColumns.map((col) => (
                                    <th
                                      key={col}
                                      className="w-36 px-4 py-2 border-r border-neutral-800/80 font-normal text-center"
                                    >
                                      {col}
                                    </th>
                                  ))}
                                  {/* Add Column Button — hanya Project Manager */}
                                  <th className="w-12 px-2 py-2 text-center relative">
                                    {can.manageColumns && (
                                      <>
                                        <button
                                      type="button"
                                      onClick={() => setShowAddColumnMenu(!showAddColumnMenu)}
                                      className="p-1 hover:text-white rounded transition cursor-pointer"
                                      title="Add column"
                                    >
                                      <Plus size={14} className="mx-auto text-neutral-400" />
                                    </button>

                                    {showAddColumnMenu && (
                                      <>
                                        <div
                                          className="fixed inset-0 z-20"
                                          onClick={() => setShowAddColumnMenu(false)}
                                        />
                                        <div className="absolute right-0 top-full mt-1 w-44 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1 z-30 animate-in fade-in zoom-in-95 duration-100 text-left">
                                          <div className="px-2.5 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80">
                                            Add Column
                                          </div>
                                          {['Priority', 'Timeline', 'Files', 'Notes'].map((col) => (
                                            <button
                                              key={col}
                                              type="button"
                                              onClick={() => handleAddColumn(col)}
                                              className="w-full px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800 rounded transition cursor-pointer text-left"
                                            >
                                              + {col}
                                            </button>
                                          ))}
                                        </div>
                                      </>
                                    )}
                                      </>
                                    )}
                                  </th>
                                </tr>
                              </thead>

                              {/* Table Body */}
                              <tbody>
                                {group.items.map((item) => {
                                  const currentStatusDef =
                                    statusList.find((s) => s.label === item.status) || statusList[statusList.length - 1] || { colorCode: '#64748b', label: item.status }
                                  const isStatusPickerOpen =
                                    activeStatusPicker?.groupId === group.id &&
                                    activeStatusPicker?.taskId === item.id
                                  const isAssigneePickerOpen =
                                    activeAssigneePicker?.groupId === group.id &&
                                    activeAssigneePicker?.taskId === item.id
                                  const isDatePickerOpen =
                                    activeDatePicker?.groupId === group.id &&
                                    activeDatePicker?.taskId === item.id
                                  const subKey = `task:${item.id}`
                                  const subtaskOpen = openSubtaskFor === subKey

                                  return (
                                    <Fragment key={item.id}>
                                    <tr
                                      className="border-b border-neutral-800/60 hover:bg-white/[0.02] transition-colors group/row"
                                    >
                                      {/* Checkbox */}
                                      <td className="px-3 py-2.5 text-center border-r border-neutral-800/80">
                                        <button
                                          type="button"
                                          onClick={() => toggleTaskCheck(group.id, item.id)}
                                          className={`w-4 h-4 rounded border flex items-center justify-center transition cursor-pointer mx-auto ${
                                            item.checked
                                              ? 'bg-blue-600 border-blue-500 text-white'
                                              : 'border-neutral-600 hover:border-neutral-400'
                                          }`}
                                        >
                                          {item.checked && <Check size={12} strokeWidth={3} />}
                                        </button>
                                      </td>

                                      {/* Item Name (klik = detail) */}
                                      <td className="px-4 py-2.5 border-r border-neutral-800/80">
                                        <div
                                          className="flex items-center gap-2 cursor-pointer"
                                          onClick={() => openTaskDetail(group.id, item.id)}
                                        >
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              toggleTaskExpand(group.id, item.id)
                                            }}
                                            className="text-neutral-500 hover:text-neutral-300 transition cursor-pointer p-0.5"
                                            title="Expand task details"
                                          >
                                            <ChevronRight
                                              size={14}
                                              className={`transition-transform duration-200 ${
                                                item.expanded ? 'rotate-90 text-blue-400' : ''
                                              }`}
                                            />
                                          </button>

                                          <span
                                            className="text-xs text-neutral-200 font-medium hover:text-white hover:underline transition"
                                            title="Klik untuk buka detail"
                                          >
                                            {item.title}
                                          </span>

                                          {/* Jumlah subtask */}
                                          {(item.subtasks || []).length > 0 && (
                                            <span className="text-[10px] text-neutral-500">
                                              ({subChildren(item, null).length})
                                            </span>
                                          )}

                                          {/* Tombol + untuk menambah subtask */}
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              if (!item.expanded) toggleTaskExpand(group.id, item.id)
                                              setOpenSubtaskFor(subKey)
                                            }}
                                            className="ml-auto p-0.5 rounded text-neutral-500 hover:text-blue-400 opacity-0 group-hover/row:opacity-100 transition cursor-pointer"
                                            title="Tambah subtask"
                                            aria-label="Tambah subtask"
                                          >
                                            <Plus size={14} strokeWidth={2.5} />
                                          </button>
                                        </div>

                                      </td>

                                      {/* Person: penanggung jawab tugas.
                                          Hanya Project Manager yang bisa mengubah;
                                          Member hanya melihat. */}
                                      <td className="px-2 py-2.5 border-r border-neutral-800/80 text-center relative">
                                        {can.assignTasks ? (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              if (isAssigneePickerOpen) {
                                                setActiveAssigneePicker(null)
                                                return
                                              }
                                              closeAllCellPickers()
                                              setActiveAssigneePicker({
                                                groupId: group.id,
                                                taskId: item.id,
                                                ...rectToAnchor(e.currentTarget),
                                              })
                                            }}
                                            className={`w-full inline-flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1 transition cursor-pointer ${
                                              item.personNames?.[0]
                                                ? 'hover:bg-neutral-800/70'
                                                : 'hover:bg-neutral-800/70 text-neutral-500'
                                            }`}
                                            title={
                                              item.personNames?.[0]
                                                ? `Penanggung jawab: ${item.personNames[0]} — klik untuk ubah`
                                                : 'Klik untuk menugaskan anggota'
                                            }
                                          >
                                            {item.personNames?.[0] ? (
                                              <>
                                                <PersonAvatar
                                                  name={item.personNames[0]}
                                                  avatar={item.personAvatars?.[0]}
                                                  size={22}
                                                />
                                                <span className="truncate max-w-[78px] text-[11px] text-neutral-300">
                                                  {item.personNames[0]}
                                                </span>
                                              </>
                                            ) : (
                                              <>
                                                <span className="w-[22px] h-[22px] rounded-full border border-dashed border-neutral-600 flex items-center justify-center shrink-0">
                                                  <Plus size={11} strokeWidth={2.5} />
                                                </span>
                                                <span className="text-[11px]">Tugaskan</span>
                                              </>
                                            )}
                                          </button>
                                        ) : (
                                          <span
                                            className="w-full inline-flex items-center justify-center gap-1.5 px-1.5 py-1"
                                            title={
                                              item.personNames?.[0]
                                                ? `Penanggung jawab: ${item.personNames[0]}`
                                                : 'Belum ditugaskan'
                                            }
                                          >
                                            {item.personNames?.[0] ? (
                                              <>
                                                <PersonAvatar
                                                  name={item.personNames[0]}
                                                  avatar={item.personAvatars?.[0]}
                                                  size={22}
                                                />
                                                <span className="truncate max-w-[78px] text-[11px] text-neutral-300">
                                                  {item.personNames[0]}
                                                </span>
                                              </>
                                            ) : (
                                              <span className="text-[11px] text-neutral-600">—</span>
                                            )}
                                          </span>
                                        )}

                                        {can.assignTasks && isAssigneePickerOpen && (
                                          <AssigneeMenu
                                            members={members}
                                            assignedNames={item.personNames || []}
                                            anchor={activeAssigneePicker}
                                            onPick={(m) => toggleTaskAssignee(group.id, item.id, m)}
                                            onClear={() => clearTaskAssignee(group.id, item.id)}
                                            onClose={() => setActiveAssigneePicker(null)}
                                          />
                                        )}
                                      </td>

                                      {/* Status Badge — popover lewat portal agar
                                          tidak tertimpa sel lain dan tidak terpotong tabel */}
                                      <td className="p-0 border-r border-neutral-800/80">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            if (isStatusPickerOpen) {
                                              setActiveStatusPicker(null)
                                              return
                                            }
                                            closeAllCellPickers()
                                            setActiveStatusPicker({
                                              groupId: group.id,
                                              taskId: item.id,
                                              ...rectToAnchor(e.currentTarget),
                                            })
                                          }}
                                          title={`Status: ${item.status} — klik untuk ubah`}
                                          style={{
                                            backgroundColor: currentStatusDef.colorCode,
                                            color: getContrastText(currentStatusDef.colorCode),
                                          }}
                                          className="w-full h-full py-2.5 px-3 text-center text-xs tracking-wide transition cursor-pointer flex items-center justify-center gap-1.5 hover:brightness-90"
                                        >
                                          <span>{item.status}</span>
                                          <ChevronDown size={12} className="opacity-70" />
                                        </button>

                                        {isStatusPickerOpen && activeStatusPicker && (
                                          <TablePopover
                                            anchor={activeStatusPicker}
                                            width={208}
                                            estimatedHeight={4 * 38 + 92}
                                            ariaLabel="Pilih status"
                                            onClose={() => setActiveStatusPicker(null)}
                                          >
                                            <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80 mb-1.5">
                                              Select Status
                                            </div>

                                            <div className="space-y-1">
                                              {statusList.map((st) => {
                                                const isSelected = item.status === st.label
                                                return (
                                                  <button
                                                    key={st.id}
                                                    type="button"
                                                    onClick={() => {
                                                      setTaskStatus(group.id, item.id, st.label)
                                                      setActiveStatusPicker(null)
                                                    }}
                                                    style={{
                                                      backgroundColor: st.colorCode,
                                                      color: getContrastText(st.colorCode),
                                                    }}
                                                    className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-center transition cursor-pointer flex items-center justify-between shadow-sm hover:brightness-90"
                                                  >
                                                    <span>{st.label}</span>
                                                    {isSelected && (
                                                      <Check size={14} strokeWidth={2.5} />
                                                    )}
                                                  </button>
                                                )
                                              })}
                                            </div>

                                            {/* Add New Label — hanya Project Manager */}
                                            {can.manageLabels && (
                                              <div className="mt-2 pt-2 border-t border-neutral-800/80">
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setActiveStatusPicker(null)
                                                    setShowManageLabels(true)
                                                  }}
                                                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-neutral-300 hover:bg-neutral-800 transition cursor-pointer"
                                                >
                                                  <Plus size={13} strokeWidth={2.5} />
                                                  <span>Add New Label</span>
                                                </button>
                                              </div>
                                            )}
                                          </TablePopover>
                                        )}
                                      </td>

                                      {/* Date — popover lewat portal (lihat Status) */}
                                      <td className="px-4 py-2.5 border-r border-neutral-800/80 text-center text-xs text-neutral-300">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            if (isDatePickerOpen) {
                                              setActiveDatePicker(null)
                                              return
                                            }
                                            closeAllCellPickers()
                                            setActiveDatePicker({
                                              groupId: group.id,
                                              taskId: item.id,
                                              ...rectToAnchor(e.currentTarget),
                                            })
                                          }}
                                          className="hover:text-white hover:underline transition cursor-pointer"
                                          title={`Tanggal: ${item.date} — klik untuk ubah`}
                                        >
                                          {item.date}
                                        </button>

                                        {isDatePickerOpen && activeDatePicker && (
                                          <TablePopover
                                            anchor={activeDatePicker}
                                            width={280}
                                            estimatedHeight={330}
                                            ariaLabel="Pilih tanggal"
                                            onClose={() => setActiveDatePicker(null)}
                                          >
                                            <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80 mb-2">
                                              Pilih Tanggal
                                            </div>
                                            <CalendarPicker
                                              value={item.date}
                                              onSelect={(d) => {
                                                setTaskDate(group.id, item.id, d)
                                                setActiveDatePicker(null)
                                              }}
                                            />
                                          </TablePopover>
                                        )}
                                      </td>

                                      {/* Extra Columns Values */}
                                      {extraColumns.map((col) => {
                                        const isFilesOpen =
                                          cellPanel?.groupId === group.id &&
                                          cellPanel?.taskId === item.id &&
                                          cellPanel?.kind === 'files'
                                        const isNotesOpen =
                                          cellPanel?.groupId === group.id &&
                                          cellPanel?.taskId === item.id &&
                                          cellPanel?.kind === 'notes'
                                        const files = item.attachments ?? []
                                        return (
                                          <td
                                            key={col}
                                            className="px-2 py-2 border-r border-neutral-800/80 text-center text-xs text-neutral-400"
                                          >
                                            {col === 'Priority' ? (
                                              <div className="py-0.5">
                                                <PriorityMenu
                                                  value={item.priority ?? 'medium'}
                                                  onSelect={(p) => setTaskPriority(group.id, item.id, p)}
                                                />
                                              </div>
                                            ) : col === 'Timeline' ? (
                                              item.date || '—'
                                            ) : col === 'Files' ? (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={(e) => openCellPanel(group.id, item.id, 'files', e.currentTarget)}
                                                  className={`w-full inline-flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1 transition cursor-pointer ${
                                                    files.length > 0
                                                      ? 'text-neutral-300 hover:bg-neutral-800/70'
                                                      : 'text-neutral-500 hover:bg-neutral-800/70'
                                                  }`}
                                                  title={
                                                    files.length > 0
                                                      ? `${files.length} berkas/tautan — klik untuk kelola`
                                                      : 'Klik untuk menambah berkas atau tautan'
                                                  }
                                                  aria-label="Kelola berkas dan tautan"
                                                >
                                                  <Paperclip size={13} className="shrink-0" />
                                                  <span className="text-[11px]">
                                                    {files.length > 0 ? `${files.length} berkas` : 'Tambah'}
                                                  </span>
                                                </button>

                                                {isFilesOpen && cellPanel && (
                                                  <TablePopover
                                                    anchor={cellPanel}
                                                    width={320}
                                                    estimatedHeight={300}
                                                    ariaLabel="Berkas dan tautan tugas"
                                                    onClose={() => setCellPanel(null)}
                                                  >
                                                    <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80 mb-1.5">
                                                      Berkas &amp; Tautan
                                                    </div>

                                                    {files.length === 0 ? (
                                                      <p className="px-2 py-2 text-[11px] text-neutral-500">
                                                        Belum ada berkas. Unggah berkas atau tempel tautan
                                                        Google Drive di bawah.
                                                      </p>
                                                    ) : (
                                                      <ul className="space-y-0.5 max-h-40 overflow-y-auto">
                                                        {files.map((a) => (
                                                          <li key={a.id} className="flex items-center gap-1.5">
                                                            <button
                                                              type="button"
                                                              onClick={() => handleOpenAttachment(a)}
                                                              className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer text-left"
                                                              title={a.url ?? a.name}
                                                            >
                                                              {a.url ? (
                                                                <Link2 size={13} className="text-blue-400 shrink-0" />
                                                              ) : (
                                                                <FileText size={13} className="text-neutral-400 shrink-0" />
                                                              )}
                                                              <span className="truncate">{a.name}</span>
                                                            </button>
                                                            <button
                                                              type="button"
                                                              onClick={() => handleRemoveAttachment(group.id, item.id, a)}
                                                              className="p-1 rounded text-neutral-600 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                                                              title="Hapus lampiran"
                                                              aria-label={`Hapus ${a.name}`}
                                                            >
                                                              <Trash2 size={12} />
                                                            </button>
                                                          </li>
                                                        ))}
                                                      </ul>
                                                    )}

                                                    <div className="mt-2 pt-2 border-t border-neutral-800/80 space-y-2">
                                                      <button
                                                        type="button"
                                                        disabled={fileBusy}
                                                        onClick={() => {
                                                          setFilePickTask({ groupId: group.id, taskId: item.id })
                                                          quickFileRef.current?.click()
                                                        }}
                                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                                                      >
                                                        {fileBusy ? (
                                                          <Loader2 size={13} className="animate-spin shrink-0" />
                                                        ) : (
                                                          <Upload size={13} className="shrink-0" />
                                                        )}
                                                        <span>{fileBusy ? 'Mengunggah…' : 'Unggah berkas'}</span>
                                                      </button>

                                                      <div className="space-y-1.5">
                                                        <div className="flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                                                          <Link2 size={11} />
                                                          <span>Tautan (Google Drive)</span>
                                                        </div>
                                                        <input
                                                          type="text"
                                                          value={linkName}
                                                          onChange={(e) => setLinkName(e.target.value)}
                                                          placeholder="Nama tautan (opsional)"
                                                          className="w-full h-8 px-2.5 bg-[#111214] border border-neutral-700 rounded-lg text-xs text-white placeholder:text-neutral-500 outline-none focus:border-blue-500 transition"
                                                        />
                                                        <input
                                                          type="text"
                                                          value={linkUrl}
                                                          onChange={(e) => setLinkUrl(e.target.value)}
                                                          onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                              e.preventDefault()
                                                              handleAddLink()
                                                            }
                                                          }}
                                                          placeholder="https://drive.google.com/..."
                                                          className="w-full h-8 px-2.5 bg-[#111214] border border-neutral-700 rounded-lg text-xs text-white placeholder:text-neutral-500 outline-none focus:border-blue-500 transition"
                                                        />
                                                        <button
                                                          type="button"
                                                          disabled={linkBusy || !linkUrl.trim()}
                                                          onClick={handleAddLink}
                                                          className="w-full inline-flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                                                        >
                                                          {linkBusy && <Loader2 size={12} className="animate-spin" />}
                                                          <span>{linkBusy ? 'Menyimpan…' : 'Tambah tautan'}</span>
                                                        </button>
                                                        {linkError && (
                                                          <p className="px-1 text-[11px] leading-snug text-rose-300">
                                                            {linkError}
                                                          </p>
                                                        )}
                                                      </div>
                                                    </div>
                                                  </TablePopover>
                                                )}
                                              </>
                                            ) : col === 'Notes' ? (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={(e) => openCellPanel(group.id, item.id, 'notes', e.currentTarget)}
                                                  className={`w-full rounded-md px-1.5 py-1 transition cursor-pointer ${
                                                    item.description
                                                      ? 'text-neutral-300 hover:bg-neutral-800/70'
                                                      : 'text-neutral-500 hover:bg-neutral-800/70'
                                                  }`}
                                                  title={item.description || 'Klik untuk menambah catatan'}
                                                  aria-label="Kelola catatan tugas"
                                                >
                                                  <span className="block max-w-[10rem] truncate mx-auto text-[11px] text-left">
                                                    {item.description || '+ Catatan'}
                                                  </span>
                                                </button>

                                                {isNotesOpen && cellPanel && (
                                                  <TablePopover
                                                    anchor={cellPanel}
                                                    width={300}
                                                    estimatedHeight={250}
                                                    ariaLabel="Catatan tugas"
                                                    onClose={() => setCellPanel(null)}
                                                  >
                                                    <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80 mb-1.5">
                                                      Catatan Tugas
                                                    </div>
                                                    <textarea
                                                      value={noteDraft}
                                                      onChange={(e) => setNoteDraft(e.target.value)}
                                                      rows={5}
                                                      autoFocus
                                                      placeholder="Tulis catatan untuk tugas ini…"
                                                      className="w-full bg-[#111214] border border-neutral-700 rounded-lg p-2 text-xs text-neutral-100 placeholder:text-neutral-500 outline-none focus:border-blue-500 transition resize-y"
                                                    />
                                                    <p className="mt-1 px-1 text-[10px] text-neutral-500">
                                                      Tersimpan sebagai deskripsi tugas (kolom Description
                                                      pada panel detail).
                                                    </p>
                                                    {noteError && (
                                                      <p className="mt-1 px-1 text-[11px] leading-snug text-rose-300">
                                                        {noteError}
                                                      </p>
                                                    )}
                                                    <div className="flex items-center justify-end gap-2 mt-2 pt-2 border-t border-neutral-800/80">
                                                      <button
                                                        type="button"
                                                        onClick={() => setCellPanel(null)}
                                                        className="px-2.5 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
                                                      >
                                                        Batal
                                                      </button>
                                                      <button
                                                        type="button"
                                                        disabled={noteBusy}
                                                        onClick={handleSaveNote}
                                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-wait transition cursor-pointer"
                                                      >
                                                        {noteBusy && <Loader2 size={12} className="animate-spin" />}
                                                        <span>{noteBusy ? 'Menyimpan…' : 'Simpan'}</span>
                                                      </button>
                                                    </div>
                                                  </TablePopover>
                                                )}
                                              </>
                                            ) : (
                                              '—'
                                            )}
                                          </td>
                                        )
                                      })}

                                      {/* Extra Column cell */}
                                      <td className="px-2 py-2.5 text-center text-neutral-600"></td>
                                    </tr>

                                    {item.expanded && (
                                      <>
                                        {renderSubtaskRows(group.id, item, null, 0)}
                                        {subtaskOpen && (
                                          <tr className="border-b border-neutral-800/60">
                                            <td className="border-r border-neutral-800/80" />
                                            <td className="px-4 py-1.5 border-r border-neutral-800/80">
                                              <div className="flex items-center gap-2 pl-[24px]">
                                                <input
                                                  type="text"
                                                  autoFocus
                                                  value={subtaskDrafts[subKey] || ''}
                                                  onChange={(e) =>
                                                    setSubtaskDrafts((d) => ({ ...d, [subKey]: e.target.value }))
                                                  }
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                      e.preventDefault()
                                                      addTaskSubtask(group.id, item.id, subtaskDrafts[subKey] || '')
                                                      setSubtaskDrafts((d) => ({ ...d, [subKey]: '' }))
                                                    }
                                                    if (e.key === 'Escape') setOpenSubtaskFor(null)
                                                  }}
                                                  placeholder="Add subtask..."
                                                  className="flex-1 bg-transparent text-xs text-neutral-200 placeholder:text-neutral-500 outline-none border-b border-neutral-700/60 pb-0.5"
                                                />
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    addTaskSubtask(group.id, item.id, subtaskDrafts[subKey] || '')
                                                    setSubtaskDrafts((d) => ({ ...d, [subKey]: '' }))
                                                  }}
                                                  className="text-[10px] font-semibold text-blue-400 hover:text-blue-300 transition cursor-pointer"
                                                >
                                                  Add
                                                </button>
                                              </div>
                                            </td>
                                            <td className="border-r border-neutral-800/80" />
                                            <td className="border-r border-neutral-800/80" />
                                            <td className="border-r border-neutral-800/80" />
                                            {extraColumns.map((c) => (
                                              <td key={c} className="border-r border-neutral-800/80" />
                                            ))}
                                            <td />
                                          </tr>
                                        )}
                                      </>
                                    )}
                                    </Fragment>
                                  )
                                })}

                                {/* Add Task Row — hanya Project Manager (UC-03) */}
                                {can.createTasks && (
                                  <tr className="border-b border-neutral-800/80">
                                    <td className="border-r border-neutral-800/80" />
                                    <td className="px-4 py-2 border-r border-neutral-800/80">
                                      <button
                                        type="button"
                                        onClick={() => openNewItemModal()}
                                        className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-blue-400 transition cursor-pointer"
                                      >
                                        <Plus size={13} strokeWidth={2.5} />
                                        <span>Add Task</span>
                                      </button>
                                    </td>
                                    <td className="border-r border-neutral-800/80" />
                                    <td className="border-r border-neutral-800/80" />
                                    <td className="border-r border-neutral-800/80" />
                                    {extraColumns.map((c) => (
                                      <td key={c} className="border-r border-neutral-800/80" />
                                    ))}
                                    <td />
                                  </tr>
                                )}

                                {/* Summary / Progress Bar Footer Row */}
                                <tr className="border-b border-neutral-800/80 bg-transparent">
                                  <td className="border-r border-neutral-800/80 py-2"></td>
                                  <td className="border-r border-neutral-800/80 py-2"></td>
                                  <td className="border-r border-neutral-800/80 py-2"></td>

                                  {/* Dynamic Multi-color Progress Bar (uses dynamic statusList) */}
                                  <td className="p-1 border-r border-neutral-800/80">
                                    <div
                                      className="h-6 w-full rounded flex overflow-hidden cursor-help shadow-sm"
                                      title={statusCounts.map((s) => `${s.label}: ${s.count}`).join(', ')}
                                    >
                                      {statusCounts.map((s) => {
                                        const pct = (s.count / totalItems) * 100
                                        if (pct <= 0) return null
                                        return (
                                          <div
                                            key={s.id}
                                            style={{ width: `${pct}%`, backgroundColor: s.colorCode }}
                                            className="h-full transition-all duration-300"
                                          />
                                        )
                                      })}
                                    </div>
                                  </td>

                                  {/* Date range pill */}
                                  <td className="py-1 px-3 border-r border-neutral-800/80 text-center">
                                    <div className="inline-block px-3 py-1 bg-[#1e2025] border border-neutral-700/60 rounded text-[11px] text-neutral-300 font-normal">
                                      {groupDateRange || '—'}
                                    </div>
                                  </td>

                                  {extraColumns.map((col) => (
                                    <td
                                      key={col}
                                      className="border-r border-neutral-800/80 py-2"
                                    ></td>
                                  ))}

                                  <td></td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </>
            )}

            {/* TAB 2: KANBAN */}
            {activeTab === 'Kanban' && (
              <KanbanView
                groups={groups}
                statusList={statusList}
                onMove={setTaskStatus}
                onOpen={openTaskDetail}
                onAdd={(statusLabel) => openNewItemModal(undefined, statusLabel)}
                canAdd={can.createTasks}
              />
            )}

            {/* TAB 3: DOC (CLIENT BRIEF) */}
            {activeTab === 'Doc' && (
              <div className="flex-1 flex flex-col">
                {/* Real Docs Full Feature Toolbar */}
                <div className="flex flex-wrap items-center gap-1.5 pb-3 mb-6 border-b border-neutral-800/80 text-neutral-300 text-xs">
                  {/* + Add Element Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowAddMenu(!showAddMenu)}
                      className="inline-flex items-center gap-1.5 h-7 px-3 bg-blue-600 hover:bg-blue-500 active:scale-95 text-white text-xs font-semibold rounded-md transition cursor-pointer shadow-sm mr-1"
                    >
                      <Plus size={14} strokeWidth={2.5} />
                      <span>Add</span>
                      <ChevronDown size={12} className="opacity-80" />
                    </button>

                    {showAddMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowAddMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-56 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                          <div className="px-3 py-1.5 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800">
                            Insert Elements
                          </div>
                          <div className="p-1 space-y-0.5">
                            <button
                              type="button"
                              onClick={() => insertNewBlock('paragraph')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <Type size={14} className="text-neutral-400" />
                              <span>Normal Text (Paragraph)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('h1')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <Heading1 size={14} className="text-blue-400" />
                              <span>Heading 1 (Large Title)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('h2')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <Heading2 size={14} className="text-indigo-400" />
                              <span>Heading 2 (Medium Text)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('h3')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <Heading3 size={14} className="text-purple-400" />
                              <span>Heading 3 (Small Text)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('quote')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <QuoteIcon size={14} className="text-amber-400" />
                              <span>Quote Block</span>
                            </button>

                            <div className="w-full h-px bg-neutral-800 my-1" />

                            <button
                              type="button"
                              onClick={() => insertNewBlock('bullet-list')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <List size={14} className="text-neutral-400" />
                              <span>Bullet List</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('numbered-list')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <ListOrdered size={14} className="text-neutral-400" />
                              <span>Numbered List</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('checklist')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <CheckSquare size={14} className="text-emerald-400" />
                              <span>Checklist / Tasks</span>
                            </button>

                            <div className="w-full h-px bg-neutral-800 my-1" />

                            <button
                              type="button"
                              onClick={() => insertNewBlock('file')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <FileText size={14} className="text-blue-400" />
                              <span>Word Document (.docx)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('image')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <ImageIcon size={14} className="text-amber-400" />
                              <span>Image Reference</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => insertNewBlock('divider')}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                            >
                              <Minus size={14} className="text-neutral-500" />
                              <span>Divider Line</span>
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Functional Undo / Redo */}
                  <div className="flex items-center gap-0.5 px-1">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={!canUndo}
                      className={`p-1.5 rounded transition cursor-pointer ${
                        canUndo
                          ? 'hover:text-white hover:bg-neutral-800/70 text-neutral-300'
                          : 'text-neutral-600 cursor-not-allowed'
                      }`}
                      title={canUndo ? 'Undo (Ctrl+Z)' : 'Nothing to undo'}
                    >
                      <Undo2 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={handleRedo}
                      disabled={!canRedo}
                      className={`p-1.5 rounded transition cursor-pointer ${
                        canRedo
                          ? 'hover:text-white hover:bg-neutral-800/70 text-neutral-300'
                          : 'text-neutral-600 cursor-not-allowed'
                      }`}
                      title={canRedo ? 'Redo (Ctrl+Y)' : 'Nothing to redo'}
                    >
                      <Redo2 size={15} />
                    </button>
                  </div>

                  <div className="w-px h-4 bg-neutral-800 mx-1" />

                  {/* Text Style Dropdown (T, H1, H2, H3, <>) */}
                  <div className="relative">
                    <button
                      type="button"
                      onMouseDown={captureSelectionFromFocus}
                      onClick={() => setShowTextStyleDropdown(!showTextStyleDropdown)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 hover:text-white hover:bg-neutral-800/60 rounded-md transition cursor-pointer text-xs font-medium border border-transparent hover:border-neutral-700/60"
                      title="Change text size / style"
                    >
                      <span className="w-4 h-4 rounded bg-neutral-800 text-blue-400 font-bold text-[10px] flex items-center justify-center">
                        {textStyleOptions.find((o) => o.type === currentTextStyle)?.short}
                      </span>
                      <span>
                        {textStyleOptions.find((o) => o.type === currentTextStyle)?.label}
                      </span>
                      <ChevronDown size={13} className="text-neutral-500" />
                    </button>

                    {showTextStyleDropdown && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowTextStyleDropdown(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-60 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                          <div className="px-3 py-1.5 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80">
                            Format Text Style
                          </div>
                          <div className="p-1 space-y-0.5">
                            {textStyleOptions.map((opt) => {
                              const isSelected = currentTextStyle === opt.type
                              return (
                                <button
                                  key={opt.type}
                                  type="button"
                                  onClick={() => applyTextStyle(opt.type)}
                                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition cursor-pointer hover:bg-neutral-800/80 ${
                                    isSelected
                                      ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                      : 'text-neutral-300'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <span className="w-6 h-6 rounded bg-[#202227] border border-neutral-700/80 text-blue-400 font-bold text-[11px] flex items-center justify-center shrink-0">
                                      {opt.short}
                                    </span>
                                    <div>
                                      <p className="font-medium text-xs leading-none">{opt.label}</p>
                                      <p className="text-[10px] text-neutral-500 mt-0.5">
                                        {opt.short} &bull; {opt.description}
                                      </p>
                                    </div>
                                  </div>
                                  {isSelected && <Check size={14} className="text-blue-500" />}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Alignment Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowAlignMenu(!showAlignMenu)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 hover:text-white hover:bg-neutral-800/60 rounded transition cursor-pointer text-xs"
                      title="Text alignment"
                    >
                      {activeBlock?.align === 'center' ? (
                        <AlignCenter size={15} />
                      ) : activeBlock?.align === 'right' ? (
                        <AlignRight size={15} />
                      ) : activeBlock?.align === 'justify' ? (
                        <AlignJustify size={15} />
                      ) : (
                        <AlignLeft size={15} />
                      )}
                      <ChevronDown size={11} className="text-neutral-500" />
                    </button>

                    {showAlignMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowAlignMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-36 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-1 z-30 animate-in fade-in zoom-in-95 duration-100 space-y-0.5">
                          <button
                            type="button"
                            onClick={() => applyAlignment('left')}
                            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs transition cursor-pointer ${
                              activeBlock?.align === 'left' || !activeBlock?.align
                                ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                : 'text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            <AlignLeft size={14} />
                            <span>Align Left</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => applyAlignment('center')}
                            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs transition cursor-pointer ${
                              activeBlock?.align === 'center'
                                ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                : 'text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            <AlignCenter size={14} />
                            <span>Center</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => applyAlignment('right')}
                            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs transition cursor-pointer ${
                              activeBlock?.align === 'right'
                                ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                : 'text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            <AlignRight size={14} />
                            <span>Align Right</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => applyAlignment('justify')}
                            className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-xs transition cursor-pointer ${
                              activeBlock?.align === 'justify'
                                ? 'bg-blue-600/15 text-blue-400 font-semibold'
                                : 'text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            <AlignJustify size={14} />
                            <span>Justify</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* List Options */}
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => applyListType('bullet-list')}
                      className={`p-1.5 rounded transition cursor-pointer ${
                        activeBlock?.type === 'bullet-list'
                          ? 'bg-blue-600 text-white'
                          : 'hover:text-white hover:bg-neutral-800/60 text-neutral-300'
                      }`}
                      title="Bullet list"
                    >
                      <List size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyListType('numbered-list')}
                      className={`p-1.5 rounded transition cursor-pointer ${
                        activeBlock?.type === 'numbered-list'
                          ? 'bg-blue-600 text-white'
                          : 'hover:text-white hover:bg-neutral-800/60 text-neutral-300'
                      }`}
                      title="Numbered list"
                    >
                      <ListOrdered size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyListType('checklist')}
                      className={`p-1.5 rounded transition cursor-pointer ${
                        activeBlock?.type === 'checklist'
                          ? 'bg-blue-600 text-white'
                          : 'hover:text-white hover:bg-neutral-800/60 text-neutral-300'
                      }`}
                      title="Checklist / Tasks"
                    >
                      <ListTodo size={15} />
                    </button>
                  </div>

                  <div className="w-px h-4 bg-neutral-800 mx-1" />

                  {/* Style Popover */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowStyleMenu(!showStyleMenu)}
                      className={`px-2.5 py-1 rounded transition cursor-pointer text-xs font-medium flex items-center gap-1 ${
                        activeBlock?.styles?.bold ||
                        activeBlock?.styles?.italic ||
                        activeBlock?.styles?.underline ||
                        activeBlock?.styles?.color ||
                        activeBlock?.styles?.bg
                          ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                          : 'hover:text-white hover:bg-neutral-800/60 text-neutral-300'
                      }`}
                      title="Text styling"
                    >
                      <Sparkles size={13} />
                      <span>Style</span>
                    </button>

                    {showStyleMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowStyleMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-64 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-3 z-30 animate-in fade-in zoom-in-95 duration-100 space-y-3">
                          <div>
                            <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5">
                              Character Format
                            </p>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleStyle('bold')}
                                className={`w-8 h-8 rounded flex items-center justify-center font-bold text-xs transition cursor-pointer border ${
                                  activeBlock?.styles?.bold
                                    ? 'bg-blue-600 border-blue-500 text-white'
                                    : 'border-neutral-700 hover:border-neutral-500 text-neutral-300'
                                }`}
                                title="Bold"
                              >
                                <Bold size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleStyle('italic')}
                                className={`w-8 h-8 rounded flex items-center justify-center italic text-xs transition cursor-pointer border ${
                                  activeBlock?.styles?.italic
                                    ? 'bg-blue-600 border-blue-500 text-white'
                                    : 'border-neutral-700 hover:border-neutral-500 text-neutral-300'
                                }`}
                                title="Italic"
                              >
                                <Italic size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleStyle('underline')}
                                className={`w-8 h-8 rounded flex items-center justify-center underline text-xs transition cursor-pointer border ${
                                  activeBlock?.styles?.underline
                                    ? 'bg-blue-600 border-blue-500 text-white'
                                    : 'border-neutral-700 hover:border-neutral-500 text-neutral-300'
                                }`}
                                title="Underline"
                              >
                                <Underline size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleStyle('strikethrough')}
                                className={`w-8 h-8 rounded flex items-center justify-center line-through text-xs transition cursor-pointer border ${
                                  activeBlock?.styles?.strikethrough
                                    ? 'bg-blue-600 border-blue-500 text-white'
                                    : 'border-neutral-700 hover:border-neutral-500 text-neutral-300'
                                }`}
                                title="Strikethrough"
                              >
                                <Strikethrough size={14} />
                              </button>
                            </div>
                          </div>

                          <div>
                            <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5">
                              Text Color
                            </p>
                            <div className="flex items-center gap-1.5">
                              {[
                                { label: 'Default', cls: 'text-neutral-200', bg: 'bg-neutral-200' },
                                { label: 'Blue', cls: 'text-blue-400', bg: 'bg-blue-500' },
                                { label: 'Emerald', cls: 'text-emerald-400', bg: 'bg-emerald-500' },
                                { label: 'Amber', cls: 'text-amber-400', bg: 'bg-amber-500' },
                                { label: 'Rose', cls: 'text-rose-400', bg: 'bg-rose-500' },
                                { label: 'Purple', cls: 'text-purple-400', bg: 'bg-purple-500' },
                              ].map((col) => (
                                <button
                                  key={col.label}
                                  type="button"
                                  onClick={() => toggleStyle('color', col.cls)}
                                  className={`w-6 h-6 rounded-full ${col.bg} transition-transform hover:scale-110 cursor-pointer flex items-center justify-center ring-offset-2 ring-offset-[#1a1b1f] ${
                                    activeBlock?.styles?.color === col.cls ? 'ring-2 ring-white' : ''
                                  }`}
                                  title={col.label}
                                />
                              ))}
                            </div>
                          </div>

                          <div>
                            <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-1.5">
                              Highlight
                            </p>
                            <div className="flex items-center gap-1.5">
                              {[
                                { label: 'None', cls: '', text: 'None' },
                                { label: 'Amber', cls: 'bg-amber-400/25', text: 'Yellow' },
                                { label: 'Blue', cls: 'bg-blue-500/25', text: 'Blue' },
                                { label: 'Emerald', cls: 'bg-emerald-500/25', text: 'Green' },
                                { label: 'Rose', cls: 'bg-rose-500/25', text: 'Red' },
                              ].map((hl) => (
                                <button
                                  key={hl.label}
                                  type="button"
                                  onClick={() => toggleStyle('bg', hl.cls)}
                                  className={`px-2 py-1 rounded text-[11px] border border-neutral-700 hover:border-neutral-500 transition cursor-pointer ${
                                    hl.cls ? hl.cls : 'bg-transparent text-neutral-400'
                                  } ${activeBlock?.styles?.bg === hl.cls ? 'ring-1 ring-white' : ''}`}
                                >
                                  {hl.text}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Mention @ */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowMentionMenu(!showMentionMenu)}
                      className="p-1.5 hover:text-white hover:bg-neutral-800/60 rounded transition cursor-pointer text-neutral-300"
                      title="Mention member (@)"
                    >
                      <AtSign size={15} />
                    </button>

                    {showMentionMenu && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setShowMentionMenu(false)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 w-60 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                          <div className="px-3 py-1.5 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800">
                            Mention Member
                          </div>
                          <div className="p-1 space-y-0.5">
                            {members.map((member) => (
                              <button
                                key={member.id}
                                type="button"
                                onClick={() => insertMention(member)}
                                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                              >
                                <div className="w-6 h-6 rounded-full overflow-hidden border border-neutral-700 shrink-0">
                                  <PersonAvatar name={member.name} avatar={member.avatar} size={24} />
                                </div>
                                <div className="overflow-hidden">
                                  <p className="font-semibold text-xs leading-none truncate">
                                    {member.name}
                                  </p>
                                  <p className="text-[10px] text-neutral-500 mt-0.5 truncate">
                                    {member.role}
                                  </p>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Doc Content Area */}
                <div className="max-w-4xl space-y-6">
                  <input
                    ref={docImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleDocImagePick}
                    className="hidden"
                  />
                  <input
                    ref={docFileInputRef}
                    type="file"
                    onChange={handleDocFilePick}
                    className="hidden"
                  />
                  {/* Doc Title Heading & Metadata Header */}
                  <div>
                    <h1 className="text-2xl font-bold text-white tracking-tight mb-3">
                      Doc
                    </h1>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-400">
                      <div className="flex items-center gap-1.5">
                        <Clock size={13} className="text-neutral-500" />
                        <span>
                          Creator{' '}
                          <strong className="text-white font-semibold">
                            {me.name || 'Pengguna'}
                          </strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-neutral-400">
                        <Clock size={13} className="text-neutral-500" />
                        <span>Last updated</span>
                        <span className="text-neutral-200">{lastUpdated || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Real Document Blocks Stream */}
                  <div className="space-y-2">
                    {docBlocks.map((block, index) => {
                      const isHeading =
                        block.type === 'h1' || block.type === 'h2' || block.type === 'h3'

                      return (
                        <div
                          key={block.id}
                          onClick={() => setActiveBlockIndex(index)}
                          className={`group/block relative ${isHeading ? 'mt-5' : ''}`}
                        >
                          <div className="absolute right-0 -top-3 opacity-0 group-hover/block:opacity-100 transition-opacity flex items-center gap-1 z-10">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                deleteBlock(index)
                              }}
                              className="p-1 rounded bg-neutral-800 hover:bg-rose-900/60 text-neutral-400 hover:text-rose-300 transition cursor-pointer shadow"
                              title="Delete block"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>

                          {(block.type === 'paragraph' ||
                            block.type === 'h1' ||
                            block.type === 'h2' ||
                            block.type === 'h3' ||
                            block.type === 'quote') && (
                            <div className="w-full relative">
                              <DocTextarea
                                value={block.content}
                                blockIndex={index}
                                onChange={(v) => handleBlockTextChange(index, block.id, v)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape' && slashMenuBlock === block.id) {
                                    e.preventDefault()
                                    setSlashMenuBlock(null)
                                    setSlashQuery('')
                                  }
                                }}
                                className={getBlockStyleClasses(block)}
                                placeholder="Type '/' for commands or start writing..."
                                autoFocus={focusBlockId === block.id}
                              />

                              {/* Slash command menu ("/") */}
                              {slashMenuBlock === block.id && (() => {
                                const opts = textStyleOptions.filter((o) =>
                                  (o.label + ' ' + o.short)
                                    .toLowerCase()
                                    .includes(slashQuery.toLowerCase())
                                )
                                return (
                                  <>
                                    <div
                                      className="fixed inset-0 z-30"
                                      onClick={() => {
                                        setSlashMenuBlock(null)
                                        setSlashQuery('')
                                      }}
                                    />
                                    <div className="absolute left-0 top-full mt-1 w-64 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl py-1.5 z-40 animate-in fade-in zoom-in-95 duration-100">
                                      <div className="px-3 py-1.5 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800/80">
                                        Text
                                      </div>
                                      <div className="p-1 space-y-0.5">
                                        {opts.length === 0 && (
                                          <p className="px-3 py-2 text-xs text-neutral-500">
                                            Tidak ada hasil.
                                          </p>
                                        )}
                                        {opts.map((opt) => (
                                          <button
                                            key={opt.type}
                                            type="button"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => applySlashStyle(block.id, opt.type)}
                                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                                          >
                                            <span className="w-7 h-7 rounded-md bg-[#202227] border border-neutral-700/80 text-neutral-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                                              {opt.short}
                                            </span>
                                            <span className="font-medium">{opt.label}</span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  </>
                                )
                              })()}
                            </div>
                          )}

                          {block.type === 'bullet-list' && (
                            <div className="space-y-1.5 pl-2">
                              {block.items?.map((item) => (
                                <div key={item.id} className="flex items-start gap-2.5">
                                  <span className="text-blue-400 text-lg leading-none select-none">
                                    &bull;
                                  </span>
                                  <input
                                    type="text"
                                    value={item.text}
                                    onChange={(e) =>
                                      updateListItem(block.id, item.id, e.target.value)
                                    }
                                    className="flex-1 bg-transparent border-none outline-none text-sm text-neutral-200 focus:text-white"
                                  />
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => addListItem(block.id)}
                                className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-blue-400 transition cursor-pointer pt-1"
                              >
                                <Plus size={12} />
                                <span>Add item</span>
                              </button>
                            </div>
                          )}

                          {block.type === 'numbered-list' && (
                            <div className="space-y-1.5 pl-2">
                              {block.items?.map((item, idx) => (
                                <div key={item.id} className="flex items-start gap-2.5">
                                  <span className="text-neutral-400 text-xs font-semibold select-none pt-0.5 w-4">
                                    {idx + 1}.
                                  </span>
                                  <input
                                    type="text"
                                    value={item.text}
                                    onChange={(e) =>
                                      updateListItem(block.id, item.id, e.target.value)
                                    }
                                    className="flex-1 bg-transparent border-none outline-none text-sm text-neutral-200 focus:text-white"
                                  />
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => addListItem(block.id)}
                                className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-blue-400 transition cursor-pointer pt-1"
                              >
                                <Plus size={12} />
                                <span>Add step</span>
                              </button>
                            </div>
                          )}

                          {block.type === 'checklist' && (
                            <div className="space-y-2 pl-2">
                              {block.items?.map((item) => (
                                <div key={item.id} className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleChecklistItem(block.id, item.id)}
                                    className={`w-4 h-4 rounded border flex items-center justify-center transition cursor-pointer ${
                                      item.checked
                                        ? 'bg-blue-600 border-blue-500 text-white'
                                        : 'border-neutral-600 hover:border-neutral-400'
                                    }`}
                                  >
                                    {item.checked && <Check size={12} strokeWidth={3} />}
                                  </button>
                                  <input
                                    type="text"
                                    value={item.text}
                                    onChange={(e) =>
                                      updateListItem(block.id, item.id, e.target.value)
                                    }
                                    className={`flex-1 bg-transparent border-none outline-none text-sm transition ${
                                      item.checked
                                        ? 'line-through text-neutral-500'
                                        : 'text-neutral-200 focus:text-white'
                                    }`}
                                  />
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => addListItem(block.id)}
                                className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-blue-400 transition cursor-pointer pt-1"
                              >
                                <Plus size={12} />
                                <span>Add checklist item</span>
                              </button>
                            </div>
                          )}

                          {block.type === 'file' && block.fileData && (
                            <div className="w-36 rounded-lg overflow-hidden border border-neutral-800 bg-[#16171b] hover:border-neutral-700 hover:shadow-lg transition-all cursor-pointer group">
                              <div className="h-24 bg-[#3b82f6] flex items-center justify-center relative group-hover:brightness-105 transition">
                                <span className="text-4xl font-extrabold text-white font-serif tracking-tighter drop-shadow-sm select-none">
                                  {block.fileData.icon}
                                </span>
                                {block.fileData.path ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      const url = docFileUrls[block.fileData!.path!]
                                      if (!url) {
                                        setNotice('Berkas sedang disiapkan, coba lagi sebentar.')
                                        return
                                      }
                                      window.open(url, '_blank', 'noopener,noreferrer')
                                    }}
                                    className="absolute bottom-2 right-2 p-1.5 rounded-md bg-black/30 hover:bg-black/50 text-white opacity-0 group-hover:opacity-100 transition cursor-pointer"
                                    title="Unduh berkas"
                                  >
                                    <Download size={14} />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setDocFileTarget(block.id)
                                      docFileInputRef.current?.click()
                                    }}
                                    className="absolute inset-0 flex items-center justify-center bg-black/40 text-[11px] font-semibold text-white opacity-0 group-hover:opacity-100 transition cursor-pointer"
                                  >
                                    {docUploading ? 'Mengunggah…' : 'Pilih berkas'}
                                  </button>
                                )}
                              </div>

                              <div className="px-2.5 py-2 bg-[#141517] border-t border-neutral-800/80">
                                <p className="text-[11px] text-neutral-300 font-medium truncate group-hover:text-blue-400 transition">
                                  {block.fileData.name}
                                </p>
                                {block.fileData.size && (
                                  <p className="text-[10px] text-neutral-500">
                                    {block.fileData.size}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}

                          {block.type === 'image' && (
                            <div className="space-y-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setImageTargetBlock(block.id)
                                  docImageInputRef.current?.click()
                                }}
                                className="w-40 h-28 rounded-lg overflow-hidden border border-neutral-800/80 relative shadow-md group cursor-pointer hover:border-blue-500/60 transition bg-[#191a1e] flex items-center justify-center"
                                title={block.imageUrl ? 'Ganti gambar' : 'Pilih gambar'}
                              >
                                {block.imageUrl ? (
                                  <Image
                                    src={
                                      /^(https?:|data:)/.test(block.imageUrl)
                                        ? block.imageUrl
                                        : (docFileUrls[block.imageUrl] ?? '')
                                    }
                                    alt={block.content || 'Image preview'}
                                    width={160}
                                    height={112}
                                    unoptimized
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                  />
                                ) : (
                                  <span className="flex flex-col items-center gap-1.5 text-[11px] text-neutral-500 group-hover:text-neutral-300 transition">
                                    <ImageIcon size={18} />
                                    Pilih gambar
                                  </span>
                                )}
                              </button>
                              {block.content && (
                                <p className="text-[11px] text-neutral-500 italic pl-1">
                                  {block.content}
                                </p>
                              )}
                            </div>
                          )}

                          {block.type === 'divider' && (
                            <div className="py-2">
                              <div className="w-full h-px bg-neutral-800" />
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {/* Bottom Quick-Add Prompt Bar */}
                  <div className="pt-4 border-t border-neutral-800/60">
                    <button
                      type="button"
                      onClick={() => insertNewBlock('paragraph')}
                      className="flex items-center gap-2.5 cursor-pointer text-neutral-500 hover:text-neutral-300 group py-1 select-none transition"
                    >
                      <span className="w-5 h-5 rounded bg-blue-600 text-white flex items-center justify-center group-hover:bg-blue-500 transition shadow-sm">
                        <Plus size={14} strokeWidth={2.5} />
                      </span>
                      <span className="text-xs sm:text-sm text-neutral-400 group-hover:text-neutral-200 transition">
                        Type something here to start writing
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: CALENDAR VIEW */}
            {activeTab === 'Calendar' && (
              <CalendarView
                groups={groups}
                statusList={statusList}
                members={members}
                getContrastTextFn={getContrastText}
                onAddTask={(date) => {
                  try {
                    const parsed = new Date(date)
                    if (!isNaN(parsed.getTime())) {
                      setDatePickerDay(parsed.getDate())
                      setDatePickerMonth(parsed.getMonth())
                      setDatePickerYear(parsed.getFullYear())
                    }
                  } catch {}
                  openNewItemModal(date)
                }}
              />
            )}

            {/* TAB: GANTT & CHART (distribusi status + timeline pengerjaan) */}
            {activeTab === 'Gantt & Chart' && (
              <GanttChartView groups={groups} statusList={statusList} />
            )}
          </div>
        </main>
      </div>

      {/* ======================== NEW ITEM MODAL DIALOG (MATCHING 4 SLIDES) ======================== */}
      {showNewItemModal && (() => {
        const currentSelectedGroup = groups.find((g) => g.id === newTaskGroup) || groups[0]
        const getGroupColorHex = (g?: TaskGroup) => {
          if (!g) return '#3b82f6'
          if (g.id === 'group-1') return '#3b82f6'
          if (g.id === 'group-2') return '#ef4444'
          if (g.id === 'group-3') return '#22c55e'
          const m = g.color?.match(/#[0-9a-fA-F]+/)
          return m ? m[0] : '#3b82f6'
        }
        const filteredGroups = groups.filter((g) =>
          g.title.toLowerCase().includes(searchGroupQuery.toLowerCase())
        )
        const selectedAssigneeMember = members.find((m) => m.name === newTaskAssignee)
        const filteredMembers = members.filter((m) =>
          m.name.toLowerCase().includes(searchPersonQuery.toLowerCase())
        )

        const statusOptionsList: StatusDef[] = [
          { id: 'in_progress', label: 'In progress', colorCode: '#f59e0b' },
          { id: 'working', label: 'Working on it', colorCode: '#ea384c' },
          { id: 'default', label: 'Default label', colorCode: '#4b5563' },
          ...statusList.filter(
            (s) =>
              !['In progress', 'Working on it', 'Default label', 'In Queue', 'working', 'done'].includes(s.label)
          ),
        ]
        const selectedStatusDef =
          statusOptionsList.find((s) => s.label === newTaskStatus) ||
          statusList.find((s) => s.label === newTaskStatus) || {
            id: 'none',
            label: newTaskStatus,
            colorCode: '#4b5563',
          }

        // Date picker calendar calculation (Tanggal, Bulan, Tahun)
        const pickerFirstDay = new Date(datePickerYear, datePickerMonth, 1).getDay()
        const pickerFirstDayOffset = (pickerFirstDay + 6) % 7 // Monday-first
        const pickerDaysInMonth = new Date(datePickerYear, datePickerMonth + 1, 0).getDate()
        const pickerDaysInPrevMonth = new Date(datePickerYear, datePickerMonth, 0).getDate()

        const pickerCells: { day: number; current: boolean }[] = []
        for (let i = pickerFirstDayOffset - 1; i >= 0; i--) {
          pickerCells.push({ day: pickerDaysInPrevMonth - i, current: false })
        }
        for (let d = 1; d <= pickerDaysInMonth; d++) {
          pickerCells.push({ day: d, current: true })
        }
        const pickerRemainder = pickerCells.length % 7
        if (pickerRemainder !== 0) {
          for (let d = 1; d <= 7 - pickerRemainder; d++) {
            pickerCells.push({ day: d, current: false })
          }
        }

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
              className="absolute inset-0 bg-black/75 backdrop-blur-[2px]"
              onClick={() => {
                setShowNewItemModal(false)
                setShowGroupDropdown(false)
                setShowPersonDropdown(false)
                setShowStatusDropdown(false)
                setShowDateDropdown(false)
              }}
            />
            <div
              className="relative w-full max-w-[460px] bg-[#1e2025] border border-[#343740] rounded-xl shadow-2xl z-10 p-6 animate-in fade-in zoom-in-95 duration-150"
              role="dialog"
              aria-modal="true"
              aria-label="Buat item baru"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between mb-6">
                <div>
                  <input
                    type="text"
                    required
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="New Item"
                    className="text-base font-semibold text-white bg-transparent border border-white/60 focus:border-blue-500 rounded px-2.5 py-1 outline-none transition"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewItemModal(false)
                    setShowGroupDropdown(false)
                    setShowPersonDropdown(false)
                    setShowStatusDropdown(false)
                    setShowDateDropdown(false)
                  }}
                  className="text-neutral-400 hover:text-white transition p-1 rounded-md hover:bg-neutral-800 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleCreateNewTask} className="space-y-3.5">
                {/* Row 1: Group (Slide 16:9 - 80 & 82) */}
                <div className="flex items-center gap-3 relative">
                  <div className="flex items-center gap-2 w-20 shrink-0">
                    <span className="w-5 h-5 rounded flex items-center justify-center bg-[#ea580c]/20 text-[#fb923c]">
                      <Folder size={12} />
                    </span>
                    <span className="text-xs text-neutral-300 font-medium">Group</span>
                  </div>
                  <div className="relative flex-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowGroupDropdown(!showGroupDropdown)
                        setShowPersonDropdown(false)
                        setShowStatusDropdown(false)
                      }}
                      className="w-full h-9 px-3 rounded-md bg-[#282a32] hover:bg-[#2f323c] border border-neutral-700/60 flex items-center gap-2 cursor-pointer transition text-left"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: getGroupColorHex(currentSelectedGroup) }}
                      />
                      <span className="text-xs text-neutral-200 truncate">
                        {currentSelectedGroup?.title || 'Tugas Pertama'}
                      </span>
                    </button>

                    {/* Group Dropdown Popover (Slide 82) */}
                    {showGroupDropdown && (
                      <div className="absolute left-0 top-full mt-1.5 w-full bg-[#1e2025] border border-neutral-700 rounded-lg shadow-2xl p-2 z-40 animate-in fade-in zoom-in-95 duration-100">
                        <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[#16171b] border border-blue-500 rounded-md mb-2">
                          <Search size={13} className="text-neutral-400 shrink-0" />
                          <input
                            type="text"
                            placeholder="Search group"
                            value={searchGroupQuery}
                            onChange={(e) => setSearchGroupQuery(e.target.value)}
                            autoFocus
                            className="bg-transparent text-xs text-white placeholder:text-neutral-500 outline-none w-full"
                          />
                        </div>
                        <div className="space-y-0.5 max-h-48 overflow-y-auto">
                          {filteredGroups.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => {
                                setNewTaskGroup(g.id)
                                setShowGroupDropdown(false)
                              }}
                              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-left text-xs transition cursor-pointer ${
                                newTaskGroup === g.id
                                  ? 'bg-blue-600/20 text-white'
                                  : 'text-neutral-200 hover:bg-neutral-800'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: getGroupColorHex(g) }}
                              />
                              <span className="truncate">{g.title}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 2: Person (Bottom-Left Slide) */}
                <div className="flex items-center gap-3 relative">
                  <div className="flex items-center gap-2 w-20 shrink-0">
                    <span className="w-5 h-5 rounded flex items-center justify-center bg-[#ca8a04]/20 text-[#facc15]">
                      <UserIcon size={12} />
                    </span>
                    <span className="text-xs text-neutral-300 font-medium">Person</span>
                  </div>
                  <div className="relative flex-1">
                    {can.assignTasks ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowPersonDropdown(!showPersonDropdown)
                            setShowGroupDropdown(false)
                            setShowStatusDropdown(false)
                          }}
                          className="w-full h-9 px-3 rounded-md bg-[#282a32] hover:bg-[#2f323c] border border-neutral-700/60 flex items-center justify-between cursor-pointer transition text-left"
                        >
                          {selectedAssigneeMember ? (
                            <div className="flex items-center gap-2">
                              <PersonAvatar
                                name={selectedAssigneeMember.name}
                                avatar={selectedAssigneeMember.avatar}
                                size={20}
                              />
                              <span className="text-xs text-neutral-200">{selectedAssigneeMember.name}</span>
                            </div>
                          ) : (
                            <div className="w-full flex items-center justify-center text-neutral-500">
                              <div className="w-5 h-5 rounded-full border border-neutral-600 flex items-center justify-center">
                                <UserIcon size={11} className="text-neutral-400" />
                              </div>
                            </div>
                          )}
                        </button>

                        {/* Person Dropdown Popover (Slide 3) */}
                        {showPersonDropdown && (
                          <div className="absolute left-0 top-full mt-1.5 w-full bg-[#1e2025] border border-neutral-700 rounded-lg shadow-2xl p-2 z-40 animate-in fade-in zoom-in-95 duration-100">
                            <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[#16171b] border border-blue-500 rounded-md mb-2">
                              <Search size={13} className="text-neutral-400 shrink-0" />
                              <input
                                type="text"
                                placeholder="Cari anggota"
                                value={searchPersonQuery}
                                onChange={(e) => setSearchPersonQuery(e.target.value)}
                                autoFocus
                                className="bg-transparent text-xs text-white placeholder:text-neutral-500 outline-none w-full"
                              />
                            </div>
                            <p className="text-[11px] font-semibold text-neutral-400 px-2 py-1">Suggested Users</p>
                            <div className="space-y-0.5 max-h-44 overflow-y-auto">
                              {filteredMembers.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => {
                                    setNewTaskAssignee(m.name)
                                    setShowPersonDropdown(false)
                                  }}
                                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-left transition cursor-pointer ${
                                    newTaskAssignee === m.name ? 'bg-blue-600/20' : 'hover:bg-neutral-800'
                                  }`}
                                >
                                  <PersonAvatar name={m.name} avatar={m.avatar} size={20} />
                                  <span className="text-xs text-neutral-200">{m.name}</span>
                                </button>
                              ))}
                            </div>
                            {can.inviteMembers && (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowPersonDropdown(false)
                                  router.push(
                                    `/project/${slugify(scopeTitle)}/${slugify(cardTitle)}/members`,
                                  )
                                }}
                                className="w-full flex items-center gap-2 px-2.5 py-2 mt-1.5 border-t border-neutral-800 text-xs text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition cursor-pointer"
                              >
                                <Mail size={13} />
                                <span>Kelola anggota &amp; undang lewat email</span>
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div
                        className="w-full h-9 px-3 rounded-md bg-[#22242b] border border-neutral-700/40 flex items-center gap-2 text-xs text-neutral-500"
                        title="Penanggung jawab ditetapkan oleh Project Manager"
                      >
                        <UserIcon size={12} />
                        <span>Ditetapkan oleh Project Manager</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: Status (Bottom-Right Slide) */}
                <div className="flex items-center gap-3 relative">
                  <div className="flex items-center gap-2 w-20 shrink-0">
                    <span className="w-5 h-5 rounded flex items-center justify-center bg-[#db2777]/20 text-[#f472b6]">
                      <Tag size={12} />
                    </span>
                    <span className="text-xs text-neutral-300 font-medium">Status</span>
                  </div>
                  <div className="relative flex-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowStatusDropdown(!showStatusDropdown)
                        setShowGroupDropdown(false)
                        setShowPersonDropdown(false)
                      }}
                      className="w-full h-9 px-3 rounded-md bg-[#282a32] hover:bg-[#2f323c] border border-neutral-700/60 flex items-center gap-2 cursor-pointer transition text-left"
                    >
                      {newTaskStatus ? (
                        <span
                          className="px-2.5 py-0.5 rounded text-xs font-semibold text-white"
                          style={{ backgroundColor: selectedStatusDef.colorCode }}
                        >
                          {newTaskStatus}
                        </span>
                      ) : (
                        <span className="text-xs text-neutral-500"></span>
                      )}
                    </button>

                    {/* Status Dropdown Popover (Slide 4) */}
                    {showStatusDropdown && (
                      <div className="absolute left-0 top-full mt-1.5 w-48 bg-[#1e2025] border border-neutral-700 rounded-lg shadow-2xl p-2 z-40 animate-in fade-in zoom-in-95 duration-100">
                        <div className="space-y-1.5">
                          {statusOptionsList.map((s) => (
                            <button
                              key={s.label}
                              type="button"
                              onClick={() => setNewTaskStatus(s.label)}
                              className="w-full py-1.5 px-3 rounded text-xs font-semibold text-white text-center shadow-sm hover:brightness-110 transition cursor-pointer"
                              style={{ backgroundColor: s.colorCode }}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>

                        {/* New Label button */}
                        {showInlineAddLabel ? (
                          <div className="mt-2 pt-2 border-t border-neutral-800 space-y-2">
                            <input
                              type="text"
                              placeholder="New label name"
                              value={inlineLabelName}
                              onChange={(e) => setInlineLabelName(e.target.value)}
                              className="w-full h-7 px-2 bg-neutral-900 border border-neutral-700 rounded text-xs text-white outline-none focus:border-blue-500"
                            />
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {COLOR_PALETTE.slice(0, 6).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => setInlineLabelColor(c)}
                                  className={`w-4 h-4 rounded-full transition ${
                                    inlineLabelColor === c ? 'ring-2 ring-white scale-110' : ''
                                  }`}
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!inlineLabelName.trim()) return
                                const label = inlineLabelName.trim()
                                let id = `custom-${Date.now()}`
                                if (projectId) {
                                  const row = await createStatus(
                                    projectId,
                                    label,
                                    inlineLabelColor,
                                    statusList.length,
                                  ).catch(() => null)
                                  if (row) id = row.id
                                }
                                const newLabel = { id, label, colorCode: inlineLabelColor }
                                setStatusList((prev) => [...prev, newLabel])
                                setNewTaskStatus(newLabel.label)
                                setInlineLabelName('')
                                setShowInlineAddLabel(false)
                              }}
                              className="w-full h-6 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowInlineAddLabel(true)}
                            className="w-full flex items-center justify-center gap-1.5 mt-2 py-1 text-xs text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition cursor-pointer"
                          >
                            <Plus size={12} strokeWidth={2.5} />
                            <span>New Label</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setShowStatusDropdown(false)}
                          className="w-full mt-2 py-1.5 bg-[#282a32] hover:bg-neutral-700 text-xs font-semibold text-neutral-200 rounded border border-neutral-700 transition cursor-pointer text-center"
                        >
                          Apply
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 4: Date (Pilihan Tanggal, Bulan, Tahun) */}
                <div className="flex items-center gap-3 relative">
                  <div className="flex items-center gap-2 w-20 shrink-0">
                    <span className="w-5 h-5 rounded flex items-center justify-center bg-[#7c3aed]/20 text-[#c084fc]">
                      <CalendarIcon size={12} />
                    </span>
                    <span className="text-xs text-neutral-300 font-medium">Date</span>
                  </div>
                  <div className="relative flex-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowDateDropdown(!showDateDropdown)
                        setShowGroupDropdown(false)
                        setShowPersonDropdown(false)
                        setShowStatusDropdown(false)
                      }}
                      className="w-full h-9 px-3 rounded-md bg-[#282a32] hover:bg-[#2f323c] border border-neutral-700/60 flex items-center justify-between cursor-pointer transition text-left"
                    >
                      <span className="text-xs text-neutral-200 truncate">
                        {newTaskDate || 'Pilih tanggal, bulan & tahun'}
                      </span>
                      <CalendarIcon size={13} className="text-neutral-400 shrink-0 ml-2" />
                    </button>

                    {/* Date Picker Popover */}
                    {showDateDropdown && (
                      <div className="absolute left-0 bottom-full mb-2 w-72 bg-[#1e2025] border border-neutral-700 rounded-xl shadow-2xl p-3.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                        {/* Header: Bulan & Tahun Selectors + Navigation */}
                        <div className="flex items-center justify-between mb-3 gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              if (datePickerMonth === 0) {
                                setDatePickerMonth(11)
                                setDatePickerYear((y) => y - 1)
                              } else {
                                setDatePickerMonth((m) => m - 1)
                              }
                            }}
                            className="p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition cursor-pointer"
                            aria-label="Previous month"
                          >
                            <ChevronLeft size={15} />
                          </button>

                          <div className="flex items-center gap-1.5">
                            {/* Pilihan Bulan (Month) */}
                            <select
                              value={datePickerMonth}
                              onChange={(e) => setDatePickerMonth(Number(e.target.value))}
                              className="bg-[#282a32] text-xs font-semibold text-neutral-200 border border-neutral-700 rounded px-2 py-1 outline-none cursor-pointer hover:border-neutral-500 transition"
                            >
                              {SHORT_MONTHS.map((m, idx) => (
                                <option key={m} value={idx}>
                                  {MONTH_NAMES[idx]}
                                </option>
                              ))}
                            </select>

                            {/* Pilihan Tahun (Year) */}
                            <select
                              value={datePickerYear}
                              onChange={(e) => setDatePickerYear(Number(e.target.value))}
                              className="bg-[#282a32] text-xs font-semibold text-neutral-200 border border-neutral-700 rounded px-2 py-1 outline-none cursor-pointer hover:border-neutral-500 transition"
                            >
                              {[2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030].map((y) => (
                                <option key={y} value={y}>
                                  {y}
                                </option>
                              ))}
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (datePickerMonth === 11) {
                                setDatePickerMonth(0)
                                setDatePickerYear((y) => y + 1)
                              } else {
                                setDatePickerMonth((m) => m + 1)
                              }
                            }}
                            className="p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition cursor-pointer"
                            aria-label="Next month"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>

                        {/* Weekday headers */}
                        <div className="grid grid-cols-7 text-center text-[10px] font-bold text-neutral-500 mb-1.5">
                          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                            <div key={d}>{d}</div>
                          ))}
                        </div>

                        {/* Calendar days grid (Tanggal) */}
                        <div className="grid grid-cols-7 gap-1 text-center">
                          {pickerCells.map((cell, cIdx) => {
                            const isSelected = cell.current && cell.day === datePickerDay
                            return (
                              <button
                                key={cIdx}
                                type="button"
                                disabled={!cell.current}
                                onClick={() => {
                                  if (!cell.current) return
                                  setDatePickerDay(cell.day)
                                }}
                                className={`h-7 rounded-md text-xs font-medium transition flex items-center justify-center ${
                                  !cell.current
                                    ? 'text-neutral-600 cursor-not-allowed'
                                    : isSelected
                                    ? 'bg-blue-600 text-white font-bold shadow'
                                    : 'text-neutral-300 hover:bg-[#282a32] hover:text-white cursor-pointer'
                                }`}
                              >
                                {cell.day}
                              </button>
                            )
                          })}
                        </div>

                        {/* Bottom Bar: Jam, Hari Ini & Tombol Simpan */}
                        <div className="mt-3 pt-2.5 border-t border-neutral-800 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1 bg-[#282a32] border border-neutral-700/80 rounded px-1.5 py-0.5">
                            <Clock size={11} className="text-neutral-400" />
                            <input
                              type="text"
                              value={datePickerTime}
                              onChange={(e) => setDatePickerTime(e.target.value)}
                              placeholder="12:00 AM"
                              className="w-16 bg-transparent text-[11px] text-white outline-none text-center font-medium"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const now = new Date()
                                setDatePickerDay(now.getDate())
                                setDatePickerMonth(now.getMonth())
                                setDatePickerYear(now.getFullYear())
                              }}
                              className="text-[11px] text-neutral-400 hover:text-white px-2 py-1 rounded hover:bg-neutral-800 transition cursor-pointer"
                            >
                              Hari ini
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const formatted = `${SHORT_MONTHS[datePickerMonth]} ${String(datePickerDay).padStart(2, '0')}, ${datePickerYear}${datePickerTime ? `, ${datePickerTime}` : ''}`
                                setNewTaskDate(formatted)
                                setShowDateDropdown(false)
                              }}
                              className="h-6 px-3 bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold rounded shadow transition cursor-pointer"
                            >
                              Pilih
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 5: Priority */}
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 w-20 shrink-0">
                    <span className="w-5 h-5 rounded flex items-center justify-center bg-[#e11d48]/20 text-[#fb7185]">
                      <Flag size={12} />
                    </span>
                    <span className="text-xs text-neutral-300 font-medium">Priority</span>
                  </div>
                  <div className="flex-1 flex items-center gap-3">
                    <PriorityMenu
                      value={newTaskPriority}
                      onSelect={setNewTaskPriority}
                      showLabel
                      align="left"
                    />
                  </div>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-3 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewItemModal(false)
                      setShowGroupDropdown(false)
                      setShowPersonDropdown(false)
                      setShowStatusDropdown(false)
                      setShowDateDropdown(false)
                    }}
                    className="text-xs text-neutral-400 hover:text-white transition px-3 py-1.5 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="h-8 px-4 text-xs font-semibold text-white bg-[#0073ea] hover:bg-blue-600 rounded-md shadow-sm transition cursor-pointer active:scale-95"
                  >
                    Create Item
                  </button>
                </div>
              </form>
            </div>
          </div>
        )
      })()}

      {/* ======================== MANAGE LABELS MODAL ======================== */}
      {showManageLabels && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowManageLabels(false)}
          />
          <div className="relative w-full max-w-md bg-[#16171b] border border-neutral-700/80 rounded-2xl shadow-2xl p-6 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-base font-bold text-white">Manage Status Labels</h2>
                <p className="text-[11px] text-neutral-400 mt-0.5">Create and customize your status labels</p>
              </div>
              <button
                type="button"
                onClick={() => setShowManageLabels(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Existing Labels */}
            <div className="space-y-2 mb-5 max-h-60 overflow-y-auto pr-1">
              {statusList.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-[#1e2025] border border-neutral-800 group"
                >
                  {/* Color Swatch (click to expand palette) */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingLabelId(editingLabelId === s.id ? null : s.id)
                      }
                      className="w-7 h-7 rounded-lg border-2 border-neutral-700 hover:border-white transition cursor-pointer shadow-sm"
                      style={{ backgroundColor: s.colorCode }}
                      title="Change color"
                    />
                    {editingLabelId === s.id && (
                      <>
                        <div
                          className="fixed inset-0 z-10"
                          onClick={() => setEditingLabelId(null)}
                        />
                        <div className="absolute top-full left-0 mt-1.5 z-20 w-52 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-3 animate-in fade-in zoom-in-95 duration-100">
                          <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-2">Pick a Color</p>
                          <div className="grid grid-cols-5 gap-1.5">
                            {COLOR_PALETTE.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => {
                                  handleUpdateLabelColor(s.id, c)
                                  setEditingLabelId(null)
                                }}
                                className="w-8 h-8 rounded-lg border-2 transition cursor-pointer hover:scale-110 hover:border-white"
                                style={{
                                  backgroundColor: c,
                                  borderColor: s.colorCode === c ? 'white' : 'transparent',
                                }}
                                title={c}
                              />
                            ))}
                          </div>
                          {/* Custom hex input */}
                          <div className="mt-2 flex items-center gap-1.5">
                            <div
                              className="w-6 h-6 rounded shrink-0 border border-neutral-600"
                              style={{ backgroundColor: s.colorCode }}
                            />
                            <input
                              type="text"
                              defaultValue={s.colorCode}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  const val = (e.target as HTMLInputElement).value.trim()
                                  if (/^#[0-9a-fA-F]{6}$/.test(val)) {
                                    handleUpdateLabelColor(s.id, val)
                                    setEditingLabelId(null)
                                  }
                                }
                              }}
                              placeholder="#hex"
                              className="flex-1 h-7 px-2 bg-[#111214] border border-neutral-700 rounded text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Label name */}
                  <span className="flex-1 text-xs font-medium text-neutral-200 truncate">{s.label}</span>

                  {/* Badge preview */}
                  <span
                    className="px-2 py-0.5 rounded text-[10px] font-semibold shrink-0"
                    style={{
                      backgroundColor: s.colorCode,
                      color: getContrastText(s.colorCode),
                    }}
                  >
                    {s.label}
                  </span>

                  {/* Delete button (only for custom labels) */}
                  {!['working', 'done', 'queue', 'stuck'].includes(s.id) && (
                    <button
                      type="button"
                      onClick={() => handleDeleteLabel(s.id)}
                      className="p-1 rounded text-neutral-600 hover:text-rose-400 hover:bg-rose-900/20 transition cursor-pointer opacity-0 group-hover:opacity-100 shrink-0"
                      title="Delete label"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Add New Label Form */}
            <div className="border-t border-neutral-800 pt-4">
              <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-3">Add New Label</p>
              <div className="flex items-center gap-2">
                {/* Color picker trigger */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingLabelId(editingLabelId === 'new' ? null : 'new')}
                    className="w-9 h-9 rounded-xl border-2 border-neutral-600 hover:border-white transition cursor-pointer shadow-sm flex items-center justify-center"
                    style={{ backgroundColor: newLabelColor }}
                    title="Pick color"
                  />
                  {editingLabelId === 'new' && (
                    <>
                      <div
                        className="fixed inset-0 z-10"
                        onClick={() => setEditingLabelId(null)}
                      />
                      <div className="absolute bottom-full left-0 mb-1.5 z-20 w-52 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-3 animate-in fade-in zoom-in-95 duration-100">
                        <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-2">Pick a Color</p>
                        <div className="grid grid-cols-5 gap-1.5">
                          {COLOR_PALETTE.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => {
                                setNewLabelColor(c)
                                setEditingLabelId(null)
                              }}
                              className="w-8 h-8 rounded-lg border-2 transition cursor-pointer hover:scale-110 hover:border-white"
                              style={{
                                backgroundColor: c,
                                borderColor: newLabelColor === c ? 'white' : 'transparent',
                              }}
                              title={c}
                            />
                          ))}
                        </div>
                        {/* Custom hex input */}
                        <div className="mt-2 flex items-center gap-1.5">
                          <div
                            className="w-6 h-6 rounded shrink-0 border border-neutral-600"
                            style={{ backgroundColor: newLabelColor }}
                          />
                          <input
                            type="text"
                            defaultValue={newLabelColor}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const val = (e.target as HTMLInputElement).value.trim()
                                if (/^#[0-9a-fA-F]{6}$/.test(val)) {
                                  setNewLabelColor(val)
                                  setEditingLabelId(null)
                                }
                              }
                            }}
                            placeholder="#hex"
                            className="flex-1 h-7 px-2 bg-[#111214] border border-neutral-700 rounded text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <input
                  type="text"
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleAddLabel() }}
                  placeholder="Label name..."
                  className="flex-1 h-9 px-3 bg-[#1e2025] border border-neutral-700 rounded-lg text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={handleAddLabel}
                  disabled={!newLabelName.trim()}
                  className="h-9 px-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>

              {/* Live preview */}
              {newLabelName.trim() && (
                <div className="mt-2.5 flex items-center gap-2">
                  <span className="text-[10px] text-neutral-400">Preview:</span>
                  <span
                    className="px-2.5 py-1 rounded text-[11px] font-semibold"
                    style={{
                      backgroundColor: newLabelColor,
                      color: getContrastText(newLabelColor),
                    }}
                  >
                    {newLabelName}
                  </span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end mt-5 pt-4 border-t border-neutral-800">
              <button
                type="button"
                onClick={() => setShowManageLabels(false)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================== ADD WORKSPACE MODAL ======================== */}
      {showAddWorkspaceModal && canManageWorkspace && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowAddWorkspaceModal(false)}
          />
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const name = newWorkspaceName.trim()
              if (!name) return
              const created = await createWorkspace(name).catch((err) => {
                setNotice(
                  `Gagal membuat workspace: ${err instanceof Error ? err.message : 'penyimpanan tidak tersedia'}`,
                )
                return null
              })
              if (created) {
                setWorkspaces((prev) => [...prev, created])
                setSelectedWorkspace(created.name)
                setNewWorkspaceName('')
                setShowAddWorkspaceModal(false)
              }
            }}
            className="relative w-full max-w-sm bg-[#1e2025] border border-[#343740] rounded-xl shadow-2xl z-10 p-6 animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-white">Buat Workspace Baru</h2>
              <button
                type="button"
                onClick={() => setShowAddWorkspaceModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <label className="block text-xs font-medium text-neutral-400 mb-1.5">
              Nama Workspace
            </label>
            <input
              type="text"
              autoFocus
              value={newWorkspaceName}
              onChange={(e) => setNewWorkspaceName(e.target.value)}
              placeholder="mis. 2027 INVISUAL"
              className="w-full h-10 px-3 bg-[#16171b] border border-neutral-700 rounded-lg text-sm text-white placeholder:text-neutral-500 outline-none focus:border-blue-500 transition"
            />

            <div className="flex items-center justify-end gap-3 pt-5">
              <button
                type="button"
                onClick={() => setShowAddWorkspaceModal(false)}
                className="text-xs text-neutral-400 hover:text-white transition px-3 py-1.5 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!newWorkspaceName.trim()}
                className="h-8 px-4 text-xs font-semibold text-white bg-[#0073ea] hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed rounded-md shadow-sm transition cursor-pointer active:scale-95"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================== TASK DETAIL MODAL (klik task) ======================== */}
      {detailTask && (() => {
        const group = groups.find((g) => g.id === detailTask.groupId)
        const task = group?.items.find((t) => t.id === detailTask.taskId)
        if (!group || !task) return null
        const statusDef = statusList.find((s) => s.label === task.status) || {
          id: 'none',
          label: task.status,
          colorCode: '#4b5563',
        }
        const close = closeTaskDetail
        const timeNow = () =>
          new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })

        const addSubtask = async () => {
          const text = detailSubtaskInput.trim()
          if (!text) return
          const subs = task.subtasks || []
          let id = `sub-${Date.now()}`
          if (projectId) {
            const row = await addSubtaskRow(task.id, text, subs.length).catch(() => null)
            if (row) id = row.id
          }
          updateTask(group.id, task.id, {
            subtasks: [...subs, { id, text, done: false }],
          })
          setDetailSubtaskInput('')
        }

        const toggleSubtask = (subId: string) => {
          const sub = (task.subtasks || []).find((s) => s.id === subId)
          if (projectId && sub) setSubtaskDone(subId, !sub.done).catch(notifySaveError)
          updateTask(group.id, task.id, {
            subtasks: (task.subtasks || []).map((s) =>
              s.id === subId ? { ...s, done: !s.done } : s
            ),
          })
        }

        const deleteSubtask = (subId: string) => {
          if (projectId) deleteSubtaskRow(subId).catch(notifySaveError)
          updateTask(group.id, task.id, {
            subtasks: (task.subtasks || []).filter((s) => s.id !== subId),
          })
        }

        // Unggah berkas sungguhan ke Supabase Storage lalu catat metadatanya (F-12).
        const addAttachment = async (file: File) => {
          setAttachmentBusy(true)
          try {
            const row = await uploadAttachment(task.id, file)
            updateTask(group.id, task.id, {
              attachments: [
                ...(task.attachments || []),
                {
                  id: row.id,
                  name: row.name,
                  owner: me.name,
                  avatar: me.avatar,
                  storagePath: row.storage_path ?? null,
                },
              ],
            })
          } catch (err) {
            notifySaveError(err)
          } finally {
            setAttachmentBusy(false)
          }
        }

        const openAttachment = async (storagePath: string | null) => {
          if (!storagePath) {
            setNotice('Berkas ini hanya tercatat namanya (diunggah sebelum fitur unggah aktif).')
            return
          }
          const url = await getAttachmentUrl(storagePath)
          if (!url) {
            setNotice('Gagal membuka lampiran.')
            return
          }
          window.open(url, '_blank', 'noopener,noreferrer')
        }

        const deleteAttachment = async (attId: string, storagePath: string | null) => {
          try {
            await deleteAttachmentWithFile(attId, storagePath)
            updateTask(group.id, task.id, {
              attachments: (task.attachments || []).filter((a) => a.id !== attId),
            })
          } catch (err) {
            notifySaveError(err)
          }
        }

        const postComment = async () => {
          const text = detailComment.trim()
          if (!text) return
          let id = `cm-${Date.now()}`
          if (projectId) {
            const row = await addCommentRow(task.id, text).catch(() => null)
            if (row) id = row.id
          }
          updateTask(group.id, task.id, {
            comments: [
              ...(task.comments || []),
              {
                id,
                author: me.name,
                text,
                time: `Today at ${timeNow()}`,
                avatar: me.avatar,
                likes: 0,
                replies: [],
              },
            ],
          })
          setDetailComment('')
        }

        const toggleCommentLike = (commentId: string) => {
          const current = (task.comments || []).find((c) => c.id === commentId)
          if (projectId && current) likeComment(commentId, (current.likes || 0) + 1).catch(notifySaveError)
          updateTask(group.id, task.id, {
            comments: (task.comments || []).map((c) =>
              c.id === commentId ? { ...c, likes: (c.likes || 0) + 1 } : c
            ),
          })
        }

        const addReply = async (commentId: string, text: string) => {
          const trimmed = text.trim()
          if (!trimmed) return
          let id = `rep-${Date.now()}`
          if (projectId) {
            const row = await addCommentRow(task.id, trimmed, commentId).catch(() => null)
            if (row) id = row.id
          }
          updateTask(group.id, task.id, {
            comments: (task.comments || []).map((c) =>
              c.id === commentId
                ? {
                    ...c,
                    replies: [
                      ...(c.replies || []),
                      {
                        id,
                        author: me.name,
                        text: trimmed,
                        time: `Today at ${timeNow()}`,
                        avatar: me.avatar,
                      },
                    ],
                  }
                : c
            ),
          })
        }

        const visibleComments = (task.comments || []).filter((c) =>
          `${c.author} ${c.text}`.toLowerCase().includes(commentSearch.toLowerCase())
        )

        return (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 md:p-5">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={close} />
            <div
              className={`relative w-full bg-[#0d0e10] border border-[#202227] rounded-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150 ${
                detailMaximized ? 'max-w-none h-full max-h-none' : 'max-w-[1400px] h-full max-h-[94vh]'
              }`}
            >
              {/* Top bar */}
              <div className="flex items-center justify-between h-11 px-4 border-b border-[#1e2025] shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-1 text-neutral-400">
                    <button
                      type="button"
                      onClick={() => setDetailMaximized(false)}
                      className="p-1 rounded hover:bg-neutral-800 hover:text-white transition cursor-pointer"
                      title="Perkecil"
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailMaximized(true)}
                      className="p-1 rounded hover:bg-neutral-800 hover:text-white transition cursor-pointer"
                      title="Perbesar"
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                  <span className="text-sm text-neutral-400 truncate">{scopeTitle}</span>
                  <span className="text-neutral-600">/</span>
                  <span className="text-sm font-medium text-white truncate">{cardTitle}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDetailMaximized((v) => !v)}
                    className="p-1.5 rounded text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
                    title={detailMaximized ? 'Perkecil' : 'Perbesar'}
                  >
                    <ChevronsRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={close}
                    className="p-1.5 rounded text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
                    title="Tutup"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 flex min-h-0">
                {/* Left: task content */}
                <div className="flex-1 overflow-y-auto no-scrollbar px-6 md:px-10 py-8">
                  <input
                    type="text"
                    value={task.title}
                    onChange={(e) => updateTaskTitle(group.id, task.id, e.target.value)}
                    className="w-full bg-transparent text-2xl md:text-3xl font-bold text-white outline-none border-b border-transparent focus:border-neutral-700 pb-0.5"
                  />

                  <div className="mt-7 space-y-5">
                    {/* Status */}
                    <div className="flex items-center gap-4 relative">
                      <Circle size={17} className="text-neutral-400 shrink-0" />
                      <span className="w-24 shrink-0 text-sm text-neutral-400">Status</span>
                      <button
                        type="button"
                        onClick={() => setDetailStatusOpen((v) => !v)}
                        style={{
                          backgroundColor: statusDef.colorCode,
                          color: getContrastText(statusDef.colorCode),
                        }}
                        className="px-4 py-1 rounded-full text-xs font-semibold transition cursor-pointer hover:brightness-90"
                      >
                        {task.status}
                      </button>

                      {detailStatusOpen && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setDetailStatusOpen(false)} />
                          <div className="absolute left-32 top-9 z-20 w-52 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-2 animate-in fade-in zoom-in-95 duration-100">
                            <div className="space-y-1">
                              {statusList.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => {
                                    setTaskStatus(group.id, task.id, s.label)
                                    setDetailStatusOpen(false)
                                  }}
                                  style={{
                                    backgroundColor: s.colorCode,
                                    color: getContrastText(s.colorCode),
                                  }}
                                  className="w-full py-1.5 px-3 rounded-lg text-xs font-semibold text-center transition cursor-pointer hover:brightness-90"
                                >
                                  {s.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Dates */}
                    <div className="flex items-center gap-4 relative">
                      <CalendarDays size={17} className="text-neutral-400 shrink-0" />
                      <span className="w-24 shrink-0 text-sm text-neutral-400">Dates</span>
                      <button
                        type="button"
                        onClick={() => setDetailDateOpen((v) => !v)}
                        className="text-sm text-neutral-200 hover:text-white hover:underline transition cursor-pointer"
                      >
                        {task.date}
                      </button>

                      {detailDateOpen && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setDetailDateOpen(false)} />
                          <div className="absolute left-32 top-9 z-20 w-72 bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl p-3 animate-in fade-in zoom-in-95 duration-100">
                            <CalendarPicker
                              value={task.date}
                              onSelect={(d) => {
                                setTaskDate(group.id, task.id, d)
                                setDetailDateOpen(false)
                              }}
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Person */}
                    <div className="flex items-center gap-4 relative">
                      <UserIcon size={17} className="text-neutral-400 shrink-0" />
                      <span className="w-24 shrink-0 text-sm text-neutral-400">Person</span>
                      {can.assignTasks ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            if (detailPersonAnchor) {
                              setDetailPersonAnchor(null)
                              return
                            }
                            const rect = e.currentTarget.getBoundingClientRect()
                            setDetailPersonAnchor({
                              top: rect.top,
                              left: rect.left,
                              width: rect.width,
                              height: rect.height,
                            })
                          }}
                          className="flex items-center gap-2 rounded-lg px-1.5 py-1 -ml-1.5 hover:bg-neutral-800/70 transition cursor-pointer"
                          title="Klik untuk mengubah penanggung jawab"
                        >
                          {task.personNames?.[0] ? (
                            <>
                              <PersonAvatar
                                name={task.personNames[0]}
                                avatar={task.personAvatars?.[0]}
                                size={26}
                              />
                              <span className="text-sm text-neutral-200">{task.personNames[0]}</span>
                            </>
                          ) : (
                            <>
                              <span className="w-[26px] h-[26px] rounded-full border border-dashed border-neutral-600 flex items-center justify-center text-neutral-500 shrink-0">
                                <Plus size={13} strokeWidth={2.5} />
                              </span>
                              <span className="text-sm text-neutral-500">Tugaskan anggota</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <span
                          className="flex items-center gap-2 px-1.5 py-1 -ml-1.5"
                          title={
                            task.personNames?.[0]
                              ? `Penanggung jawab: ${task.personNames[0]}`
                              : 'Belum ditugaskan'
                          }
                        >
                          {task.personNames?.[0] ? (
                            <>
                              <PersonAvatar
                                name={task.personNames[0]}
                                avatar={task.personAvatars?.[0]}
                                size={26}
                              />
                              <span className="text-sm text-neutral-200">{task.personNames[0]}</span>
                            </>
                          ) : (
                            <span className="text-sm text-neutral-600">Belum ditugaskan</span>
                          )}
                        </span>
                      )}

                      {can.assignTasks && detailPersonAnchor && (
                        <AssigneeMenu
                          members={members}
                          assignedNames={task.personNames || []}
                          anchor={detailPersonAnchor}
                          onPick={(m) => toggleTaskAssignee(group.id, task.id, m)}
                          onClear={() => clearTaskAssignee(group.id, task.id)}
                          onClose={() => setDetailPersonAnchor(null)}
                        />
                      )}
                    </div>

                    {/* Priority */}
                    <div className="flex items-center gap-4 relative">
                      <Flag size={17} className="text-neutral-400 shrink-0" />
                      <span className="w-24 shrink-0 text-sm text-neutral-400">Priority</span>
                      <PriorityMenu
                        value={task.priority ?? 'medium'}
                        onSelect={(p) => setTaskPriority(group.id, task.id, p)}
                        showLabel
                        align="left"
                      />
                    </div>
                  </div>

                  <div className="my-7 border-t border-[#1e2025]" />

                  {/* Description */}
                  <textarea
                    value={task.description || ''}
                    onChange={(e) => updateTaskDescription(group.id, task.id, e.target.value)}
                    placeholder="Add description"
                    rows={3}
                    className="w-full bg-transparent text-sm text-neutral-300 placeholder:text-neutral-500 resize-none outline-none leading-relaxed"
                  />

                  <div className="my-7 border-t border-[#1e2025]" />

                  {/* Subtasks */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setDetailShowSubtasks((v) => !v)}
                      className="flex items-center gap-2.5 text-sm text-neutral-200 hover:text-white transition cursor-pointer"
                    >
                      <ChevronRight
                        size={16}
                        className={`text-neutral-400 transition-transform ${
                          detailShowSubtasks ? 'rotate-90' : ''
                        }`}
                      />
                      <span className="font-medium">Subtasks</span>
                      <span className="text-xs text-neutral-500">
                        {(task.subtasks || []).length} subtasks
                      </span>
                    </button>

                    {detailShowSubtasks && (
                      <div className="mt-3 space-y-1.5">
                        {(task.subtasks || []).map((s) => (
                          <div key={s.id} className="flex items-center gap-2 group/sub pl-6">
                            <button
                              type="button"
                              onClick={() => toggleSubtask(s.id)}
                              className={`w-4 h-4 rounded border flex items-center justify-center transition cursor-pointer shrink-0 ${
                                s.done ? 'bg-blue-600 border-blue-500 text-white' : 'border-neutral-600'
                              }`}
                            >
                              {s.done && <Check size={11} strokeWidth={3} />}
                            </button>
                            <span
                              className={`flex-1 text-sm ${
                                s.done ? 'text-neutral-500 line-through' : 'text-neutral-200'
                              }`}
                            >
                              {s.text}
                            </span>
                            {can.deleteTasks && (
                              <button
                                type="button"
                                onClick={() => deleteSubtask(s.id)}
                                className="p-1 rounded text-neutral-600 hover:text-rose-400 opacity-0 group-hover/sub:opacity-100 transition cursor-pointer"
                                title="Hapus subtask"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        ))}

                        <div className="pl-6 flex items-center gap-2">
                          <input
                            type="text"
                            value={detailSubtaskInput}
                            onChange={(e) => setDetailSubtaskInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                addSubtask()
                              }
                            }}
                            placeholder="Add subtask..."
                            className="flex-1 bg-transparent text-sm text-neutral-200 placeholder:text-neutral-500 outline-none py-1"
                          />
                          {detailSubtaskInput.trim() && (
                            <button
                              type="button"
                              onClick={addSubtask}
                              className="text-xs font-semibold text-blue-400 hover:text-blue-300 transition cursor-pointer"
                            >
                              Add
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="my-7 border-t border-[#1e2025]" />

                  {/* Attach file */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setDetailShowAttach((v) => !v)}
                      className="flex items-center gap-2.5 text-sm text-neutral-200 hover:text-white transition cursor-pointer"
                    >
                      <ChevronDown
                        size={16}
                        className={`text-neutral-400 transition-transform ${
                          detailShowAttach ? '' : '-rotate-90'
                        }`}
                      />
                      <span className="font-medium">Attach file</span>
                      <span className="text-xs text-neutral-500">
                        {(task.attachments || []).length} file
                      </span>
                    </button>

                    {detailShowAttach && (
                      <div className="mt-4 space-y-4">
                        {/* Dropzone */}
                        <label
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault()
                            Array.from(e.dataTransfer.files).forEach((f) => addAttachment(f))
                          }}
                          className="flex items-center justify-center h-14 rounded-lg border border-dashed border-neutral-700 bg-[#141518]/60 hover:border-neutral-500 hover:bg-[#16171b] transition cursor-pointer"
                        >
                          <span className="text-sm text-neutral-400">
                            {attachmentBusy ? 'Mengunggah…' : 'Drop or browse file here'}
                          </span>
                          <input
                            type="file"
                            multiple
                            disabled={attachmentBusy}
                            className="hidden"
                            onChange={(e) => {
                              Array.from(e.target.files || []).forEach((f) => addAttachment(f))
                              e.target.value = ''
                            }}
                          />
                        </label>

                        {/* File cards */}
                        {(task.attachments || []).length > 0 && (
                          <div className="flex flex-wrap gap-4">
                            {(task.attachments || []).map((a) => (
                              <div
                                key={a.id}
                                className="relative w-[210px] rounded-xl border border-[#24262c] bg-[#181a1d] group/att hover:border-neutral-600 transition"
                              >
                                <div
                                  className="h-[118px] flex items-center justify-center cursor-pointer"
                                  onClick={() => openAttachment(a.storagePath ?? null)}
                                  title="Buka lampiran"
                                >
                                  <FileText size={40} strokeWidth={1.4} className="text-[#3b82f6]" />
                                </div>
                                <div className="flex items-center justify-between px-3 pb-3">
                                  <span className="text-[11px] text-neutral-300 truncate max-w-[110px]">
                                    {a.name}
                                  </span>
                                  {a.avatar ? (
                                    <span className="relative w-6 h-6 rounded-full overflow-hidden border border-neutral-700 shrink-0">
                                      <Image src={a.avatar} alt={a.owner || 'Uploader'} fill sizes="24px" className="object-cover" />
                                    </span>
                                  ) : (
                                    <span className="w-6 h-6 rounded-full bg-neutral-700 text-[10px] font-semibold text-white flex items-center justify-center shrink-0">
                                      {(a.owner || 'U').charAt(0).toUpperCase()}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => deleteAttachment(a.id, a.storagePath ?? null)}
                                  className="absolute top-2 right-2 p-1 rounded-md bg-black/40 text-neutral-300 hover:text-rose-400 hover:bg-black/60 opacity-0 group-hover/att:opacity-100 transition cursor-pointer"
                                  title="Hapus lampiran"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: comments */}
                <div className="hidden md:flex w-[360px] lg:w-[420px] shrink-0 border-l border-[#1e2025] flex-col">
                  <div className="h-12 px-4 flex items-center justify-between border-b border-[#1e2025] shrink-0 gap-2">
                    {showCommentSearch ? (
                      <div className="flex-1 flex items-center gap-2 h-8 px-2.5 rounded-lg bg-[#141518] border border-[#2a2c32]">
                        <Search size={14} className="text-neutral-500 shrink-0" />
                        <input
                          type="text"
                          autoFocus
                          value={commentSearch}
                          onChange={(e) => setCommentSearch(e.target.value)}
                          placeholder="Cari komentar..."
                          className="flex-1 bg-transparent text-xs text-neutral-200 placeholder:text-neutral-500 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setShowCommentSearch(false)
                            setCommentSearch('')
                          }}
                          className="text-neutral-500 hover:text-white transition cursor-pointer"
                          title="Tutup pencarian"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="text-sm font-semibold text-neutral-200">
                          Comments
                          {(task.comments || []).length > 0 && (
                            <span className="ml-2 text-xs text-neutral-500">
                              {(task.comments || []).length}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowCommentSearch(true)}
                          className="p-1 rounded text-neutral-400 hover:text-white transition cursor-pointer"
                          title="Cari komentar"
                        >
                          <Search size={16} />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-3">
                    {visibleComments.length === 0 ? (
                      <p className="text-xs text-neutral-600 text-center mt-8">
                        {commentSearch ? 'Komentar tidak ditemukan.' : 'Belum ada komentar.'}
                      </p>
                    ) : (
                      visibleComments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-[#24262c] bg-[#181a1d] p-3"
                        >
                          <div className="flex gap-2.5">
                            {c.avatar ? (
                              <span className="relative w-7 h-7 rounded-full overflow-hidden shrink-0">
                                <Image
                                  src={c.avatar}
                                  alt={c.author}
                                  fill
                                  sizes="28px"
                                  className="object-cover"
                                />
                              </span>
                            ) : (
                              <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                                {c.author.charAt(0).toUpperCase()}
                              </span>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-neutral-200">
                                  {c.author}
                                </span>
                                <span className="text-[10px] text-neutral-500">{c.time}</span>
                              </div>
                              <p className="text-sm text-neutral-300 break-words mt-1">
                                {c.text}
                              </p>

                              {(c.replies || []).length > 0 && (
                                <div className="mt-2 space-y-2 border-l border-[#2a2c32] pl-3">
                                  {(c.replies || []).map((r) => (
                                    <div key={r.id} className="flex gap-2">
                                      {r.avatar ? (
                                        <span className="relative w-6 h-6 rounded-full overflow-hidden shrink-0">
                                          <Image
                                            src={r.avatar}
                                            alt={r.author}
                                            fill
                                            sizes="24px"
                                            className="object-cover"
                                          />
                                        </span>
                                      ) : (
                                        <span className="w-6 h-6 rounded-full bg-neutral-700 text-white text-[10px] font-semibold flex items-center justify-center shrink-0">
                                          {r.author.charAt(0).toUpperCase()}
                                        </span>
                                      )}
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2">
                                          <span className="text-[11px] font-semibold text-neutral-200">
                                            {r.author}
                                          </span>
                                          <span className="text-[10px] text-neutral-500">
                                            {r.time}
                                          </span>
                                        </div>
                                        <p className="text-xs text-neutral-300 break-words">
                                          {r.text}
                                        </p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="flex items-center gap-4 mt-2 text-neutral-400">
                                <button
                                  type="button"
                                  onClick={() => toggleCommentLike(c.id)}
                                  className="flex items-center gap-1 text-[11px] hover:text-white transition cursor-pointer"
                                  title="Suka"
                                >
                                  <ThumbsUp size={13} />
                                  {(c.likes || 0) > 0 && <span>{c.likes}</span>}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDetailReplyTo((v) => (v === c.id ? null : c.id))
                                    setDetailReplyText('')
                                  }}
                                  className="text-[11px] hover:text-white transition cursor-pointer"
                                >
                                  Reply
                                </button>
                              </div>

                              {detailReplyTo === c.id && (
                                <div className="flex items-center gap-2 mt-2">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={detailReplyText}
                                    onChange={(e) => setDetailReplyText(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        addReply(c.id, detailReplyText)
                                        setDetailReplyTo(null)
                                        setDetailReplyText('')
                                      }
                                      if (e.key === 'Escape') setDetailReplyTo(null)
                                    }}
                                    placeholder="Tulis balasan..."
                                    className="flex-1 bg-transparent text-xs text-neutral-200 placeholder:text-neutral-500 outline-none border-b border-[#2a2c32] pb-1"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      addReply(c.id, detailReplyText)
                                      setDetailReplyTo(null)
                                      setDetailReplyText('')
                                    }}
                                    className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 transition cursor-pointer"
                                  >
                                    Kirim
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="p-4 shrink-0">
                    <div className="rounded-xl border border-[#2a2c32] bg-[#141518] p-3">
                      <textarea
                        ref={commentInputRef}
                        value={detailComment}
                        onChange={(e) => setDetailComment(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            postComment()
                          }
                        }}
                        placeholder="Write a comment.."
                        rows={2}
                        className="w-full bg-transparent text-sm text-neutral-200 placeholder:text-neutral-500 resize-none outline-none"
                      />
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-center gap-3 text-neutral-400">
                          <label className="cursor-pointer" title="Attach file">
                            <Paperclip size={16} className="hover:text-white transition" />
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0]
                                if (f) addAttachment(f)
                                e.target.value = ''
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              setDetailComment((v) => (v ? v : ':smile: '))
                            }
                            className="cursor-pointer"
                            title="Emoji"
                          >
                            <Smile size={16} className="hover:text-white transition" />
                          </button>

                          {/* Mention anggota: sumber data tab "I got a mention". */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setShowCommentMention((v) => !v)}
                              className="cursor-pointer"
                              title="Mention member (@)"
                              aria-label="Mention member"
                              aria-expanded={showCommentMention}
                            >
                              <AtSign size={16} className="hover:text-white transition" />
                            </button>

                            {showCommentMention && (
                              <>
                                <div
                                  className="fixed inset-0 z-20"
                                  onClick={() => setShowCommentMention(false)}
                                />
                                <div className="absolute bottom-full left-0 mb-2 w-60 max-h-64 overflow-y-auto bg-[#1a1b1f] border border-neutral-700/80 rounded-xl shadow-2xl py-1.5 z-30">
                                  <div className="px-3 py-1.5 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800">
                                    Mention Member
                                  </div>
                                  <div className="p-1 space-y-0.5">
                                    {members.length === 0 && (
                                      <p className="px-2.5 py-2 text-[11px] text-neutral-500">
                                        Belum ada anggota di project ini.
                                      </p>
                                    )}
                                    {members.map((member) => (
                                      <button
                                        key={member.id}
                                        type="button"
                                        onClick={() => insertCommentMention(member)}
                                        className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs text-neutral-200 hover:bg-neutral-800 transition cursor-pointer"
                                      >
                                        <div className="w-6 h-6 rounded-full overflow-hidden border border-neutral-700 shrink-0">
                                          <PersonAvatar name={member.name} avatar={member.avatar} size={24} />
                                        </div>
                                        <div className="overflow-hidden">
                                          <p className="font-semibold text-xs leading-none truncate">
                                            {member.name}
                                          </p>
                                          <p className="text-[10px] text-neutral-500 mt-0.5 truncate">
                                            {member.role}
                                          </p>
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={postComment}
                          disabled={!detailComment.trim()}
                          className="w-9 h-9 rounded-lg bg-[#2563eb] hover:bg-blue-600 disabled:opacity-50 flex items-center justify-center text-white transition cursor-pointer"
                          title="Kirim komentar"
                        >
                          <Send size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Notifikasi gagal simpan (mis. kolom subtask belum dimigrasi) */}
      {notice && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] max-w-md flex items-start gap-3 px-4 py-2.5 rounded-lg bg-rose-600/95 text-white text-xs shadow-2xl">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-0.5 hover:opacity-80 transition cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ======================== BULK DELETE CONFIRM ======================== */}
      {showBulkDeleteModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowBulkDeleteModal(false)}
          />
          <div className="relative w-full max-w-sm bg-[#1e2025] border border-[#343740] rounded-xl shadow-2xl z-10 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">Hapus Tugas Terpilih</h2>
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-sm text-neutral-300">
              Hapus <span className="font-semibold text-white">{selectedTasks.length} tugas</span>{' '}
              yang dipilih? Tindakan ini tidak bisa dibatalkan.
            </p>
            <div className="flex items-center justify-end gap-3 pt-5">
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="text-xs text-neutral-400 hover:text-white transition px-3 py-1.5 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                className="h-8 px-4 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-md shadow-sm transition cursor-pointer active:scale-95"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================== ADD GROUP MODAL ======================== */}
      {showAddGroupModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setShowAddGroupModal(false)}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleAddNewGroup()
            }}
            className="relative w-full max-w-sm bg-[#1e2025] border border-[#343740] rounded-xl shadow-2xl z-10 p-6"
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-bold text-white">Tambah Grup Tugas</h2>
              <button
                type="button"
                onClick={() => setShowAddGroupModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <label className="block text-xs font-medium text-neutral-400 mb-1.5">
              Nama Grup
            </label>
            <input
              type="text"
              autoFocus
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="mis. Desain Logo"
              className="w-full h-10 px-3 bg-[#16171b] border border-neutral-700 rounded-lg text-sm text-white placeholder:text-neutral-500 outline-none focus:border-blue-500 transition"
            />

            {/* Penanda warna grup (dipilih Project Manager) */}
            <label className="block text-xs font-medium text-neutral-400 mt-4 mb-2">
              Warna Grup
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_PALETTE.map((hex) => {
                const active = newGroupColor.toLowerCase() === hex.toLowerCase()
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setNewGroupColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-7 h-7 rounded-full border-2 transition cursor-pointer ${
                      active
                        ? 'border-white scale-110 shadow-lg'
                        : 'border-transparent hover:scale-105'
                    }`}
                    aria-label={`Warna ${hex}`}
                    aria-pressed={active}
                    title={hex}
                  />
                )
              })}
            </div>
            <p className="mt-2 flex items-center gap-2 text-[11px] text-neutral-500">
              <span
                className="inline-block w-3 h-3 rounded-full"
                style={{ backgroundColor: newGroupColor }}
              />
              Pratinjau: <span style={{ color: newGroupColor }}>{newGroupName || 'Nama Grup'}</span>
            </p>

            <div className="flex items-center justify-end gap-3 pt-5">
              <button
                type="button"
                onClick={() => setShowAddGroupModal(false)}
                className="text-xs text-neutral-400 hover:text-white transition px-3 py-1.5 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!newGroupName.trim()}
                className="h-8 px-4 text-xs font-semibold text-white bg-[#0073ea] hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed rounded-md shadow-sm transition cursor-pointer active:scale-95"
              >
                Tambah
              </button>
            </div>
          </form>
        </div>
      )}



      <NotificationPanel open={showNotifications} onClose={() => setShowNotifications(false)} />
    </div>
  )
}
