'use server'

import { requireAdmin } from '@/lib/auth-guard'
import { getAdminSupabase } from '@/lib/supabase'
import type { Modelo } from '@/lib/ciclos'

export async function lerModelos(): Promise<Modelo[]> {
  await requireAdmin()
  const {data,error} = await getAdminSupabase().from('configuracoes')
    .select('valor').like('chave','modelo-ciclo:%').order('atualizado_em',{ascending:false})
  if(error) throw new Error(error.message)
  return data.map(row=>row.valor)
}

export async function gravarModelo(modelo: Modelo, remover=false) {
  const {user} = await requireAdmin()
  if (!/^[0-9a-f-]{36}$/.test(modelo.id) || !modelo.nome.trim() || modelo.nome.length>100 ||
    !Array.isArray(modelo.itens) || !modelo.itens.length || modelo.itens.length>100 ||
    modelo.itens.some(i=>!i.titulo.trim() || typeof i.roteiro !== 'string')) throw new Error('Modelo inválido')
  const chave = 'modelo-ciclo:'+modelo.id
  const db = getAdminSupabase().from('configuracoes')
  const {error} = remover ? await db.delete().eq('chave',chave) :
    await db.upsert({chave,valor:modelo,atualizado_em:new Date().toISOString(),atualizado_por:user.id})
  if(error) throw new Error(error.message)
}
