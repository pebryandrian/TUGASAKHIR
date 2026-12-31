import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Hanya izinkan tujuan relatif di origin yang sama. Tanpa ini, nilai `next`
// seperti "@evil.com" atau "//evil.com" membuat redirect `${origin}${next}`
// mengarah ke domain lain (open redirect).
function safeNextPath(raw: string | null, origin: string): string {
  if (!raw) return '/home'
  try {
    const url = new URL(raw, origin)
    if (url.origin !== origin) return '/home'
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return '/home'
  }
}

// Handles Supabase email links: signup confirmation and password recovery.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = safeNextPath(searchParams.get('next'), origin)

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(`${origin}${next}`)
  }

  return NextResponse.redirect(`${origin}/signin?error=auth`)
}
