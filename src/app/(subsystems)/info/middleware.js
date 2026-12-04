import { createMiddlewareClient } from '@supabase/auth-helpers-nextjs'
import { NextResponse } from 'next/server'

export async function middleware(req) {
  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req, res })

  const {
    data: { session },
  } = await supabase.auth.getSession()

  const pathname = req.nextUrl.pathname
  const isProtectedPath = ['/info/profile', '/info/dashboard'].some((path) =>
    pathname.startsWith(path)
  )
  const isAuthPath = ['/info/auth/login', '/info/auth/register', '/info/auth/forgot-password', '/info/auth/verify-email'].some((path) =>
    pathname.startsWith(path)
  )
  const isAdminPath = pathname.startsWith('/info/admin')

  if (isProtectedPath && !session) {
    return NextResponse.redirect(new URL('/info/auth/login', req.url))
  }

  if (isAuthPath && session) {
    return NextResponse.redirect(new URL('/info/dashboard', req.url))
  }

  if (isAdminPath) {
    if (!session) {
      return NextResponse.redirect(new URL('/info/auth/login', req.url))
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('user_type')
      .eq('id', session.user.id)
      .single()

    if (!profile || profile.user_type?.toString().trim().toLowerCase() !== 'admin') {
      return NextResponse.redirect(new URL('/info/dashboard', req.url))
    }
  }

  return res
}

export const config = {
  matcher: ['/info/:path*'],
}