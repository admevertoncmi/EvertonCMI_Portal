import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: { headers: request.headers },
  })

  // Configuração padrão do Supabase SSR para Middleware
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookies) {
          // A sessão pode ocupar vários cookies. Preserve todos ao renovar.
          cookies.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const redirect = (path: string) => {
    const target = NextResponse.redirect(new URL(path, request.url))
    response.cookies.getAll().forEach(cookie => target.cookies.set(cookie))
    return target
  }

  // Define as rotas que estamos protegendo
  const isAdminDashboard = request.nextUrl.pathname.startsWith('/admin/dashboard')
  const isEditorRoute = request.nextUrl.pathname.startsWith('/editor')
  const isLogin = request.nextUrl.pathname === '/' && request.method === 'GET'

  // 1. Não está logado e tentou acessar área restrita? Chuta pro login.
  if (!user && (isAdminDashboard || isEditorRoute || request.nextUrl.pathname.startsWith('/planner'))) {
    return redirect('/')
  }

  // 2. Está logado? Verifica as permissões pelo perfil da equipe
  //    (user_metadata é editável pelo próprio usuário, não serve para permissão).
  if (user && (isAdminDashboard || isEditorRoute || isLogin)) {
    const { data: perfil } = await supabase.from('perfis_equipe').select('role').eq('id', user.id).maybeSingle()
    if (!perfil) {
      if (isLogin) return response
      return redirect('/')
    }
    const role = perfil.role
    if (isLogin) {
      if (role === 'admin') return redirect('/admin/dashboard')
      if (role === 'planner') return redirect('/planner')
      if (role === 'editor' || role === 'designer') return redirect('/editor')
      return response
    }
    const isAdmin = role === 'admin'
    const isEditor = role === 'editor'
    const isDesigner = role === 'designer' // 🔥 O Segurança agora conhece o Designer!

    // Se tentar acessar o Admin e NÃO for Admin, joga pro Editor
    if (isAdminDashboard && !isAdmin) {
      return redirect('/editor')
    }

    // Se tentar acessar o Editor e não tiver permissão
    // 🔥 Agora o Designer também tem permissão para entrar na rota /editor
    if (isEditorRoute && !isEditor && !isDesigner && !isAdmin) {
      return redirect('/')
    }
  }

  return response
}

// O Middleware só vai agir nessas rotas específicas:
export const config = {
  matcher: [
    '/',
    '/planner/:path*',
    '/admin/dashboard/:path*', 
    '/editor/:path*'
  ],
}
