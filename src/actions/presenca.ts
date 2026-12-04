'use server'

import { getAdminSupabase } from '@/lib/supabase'
import { requireEquipe } from '@/lib/auth-guard'

// "Visto por último" da equipe (coluna perfis_equipe.visto_em, criada por supabase-presenca-equipe.sql).
// Sem a coluna no banco, as duas funções só não fazem nada: o online/ausente continua funcionando.

/** Marca que a pessoa logada está ativa agora. */
export async function marcarPresenca(): Promise<void> {
  try {
    const { user } = await requireEquipe()
    await getAdminSupabase().from('perfis_equipe').update({ visto_em: new Date().toISOString() }).eq('id', user.id)
  } catch { /* coluna ainda não criada ou sessão expirada */ }
}

/** Quando cada membro foi visto ativo pela última vez (id -> data ISO). */
export async function vistoEquipe(): Promise<Record<string, string>> {
  try {
    await requireEquipe()
    const { data, error } = await getAdminSupabase().from('perfis_equipe').select('id, visto_em')
    if (error) return {}
    const r: Record<string, string> = {}
    for (const m of (data || []) as { id: string; visto_em: string | null }[]) if (m.visto_em) r[m.id] = m.visto_em
    return r
  } catch { return {} }
}
