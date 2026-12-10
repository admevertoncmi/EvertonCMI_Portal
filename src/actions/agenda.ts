'use server'

// Agenda semanal do Google no Início.
// Usa só uma chave de API do Google (Google Calendar API) e o ID de uma ou mais agendas PÚBLICAS:
// o painel apenas lê os compromissos, não cria nem edita. A chave fica na tabela configuracoes
// (linha 'google_agenda') e só é usada aqui no servidor; a tela de configurações recebe ela mascarada.

import { getAdminSupabase } from '@/lib/supabase'
import { requireAdmin, requireEquipe } from '@/lib/auth-guard'

const CHAVE = 'google_agenda'
const FUSO = 'America/Sao_Paulo'
const REFERER = process.env.GOOGLE_AGENDA_REFERER || 'https://evertoncmi.vercel.app/'

type ConfigAgenda = { apiKey: string; agendas: string[] }

export type EventoAgenda = {
  id: string
  titulo: string
  inicio: string // ISO com hora, ou AAAA-MM-DD quando é o dia todo
  fim: string
  diaTodo: boolean
  local?: string
  link?: string
  agenda: number // posição da agenda na lista (para a cor)
}

export type ResultadoAgenda =
  | { ok: true; eventos: EventoAgenda[]; avisos: string[]; motivo?: undefined; mensagem?: undefined }
  | { ok: false; motivo: 'nao_configurada' | 'erro'; mensagem?: string }

async function lerConfig(): Promise<ConfigAgenda | null> {
  try {
    const { data } = await getAdminSupabase().from('configuracoes').select('valor').eq('chave', CHAVE).maybeSingle()
    const v = data?.valor as Partial<ConfigAgenda> | undefined
    if (!v?.apiKey || !Array.isArray(v.agendas) || v.agendas.length === 0) return null
    return { apiKey: String(v.apiKey), agendas: v.agendas.map(String).filter(Boolean) }
  } catch {
    return null
  }
}

const mascarar = (k: string) => (k.length <= 8 ? '••••' : `${k.slice(0, 4)}••••••••${k.slice(-4)}`)

/** Para a tela Configurações › Agenda do Google. Só admin. A chave volta mascarada. */
export async function lerConfigAgenda() {
  await requireAdmin()
  const c = await lerConfig()
  return { temChave: !!c, chaveMascarada: c ? mascarar(c.apiKey) : '', agendas: c?.agendas ?? [] }
}

/** Salva a configuração. apiKey vazia mantém a chave já salva. Só admin. */
export async function salvarConfigAgenda(entrada: { apiKey?: string; agendas: string[] }) {
  const { user } = await requireAdmin()
  const atual = await lerConfig()
  const apiKey = (entrada.apiKey || '').trim() || atual?.apiKey || ''
  const agendas = entrada.agendas.map(a => a.trim()).filter(Boolean)
  if (!apiKey) throw new Error('Cole a chave de API do Google')
  if (agendas.length === 0) throw new Error('Informe o ID de pelo menos uma agenda')
  const { error } = await getAdminSupabase().from('configuracoes').upsert({
    chave: CHAVE, valor: { apiKey, agendas }, atualizado_em: new Date().toISOString(), atualizado_por: user.id,
  })
  if (error) throw new Error(error.message)
  return { temChave: true, chaveMascarada: mascarar(apiKey), agendas }
}

/** Desliga a agenda (apaga a chave e as agendas). Só admin. */
export async function removerConfigAgenda() {
  await requireAdmin()
  const { error } = await getAdminSupabase().from('configuracoes').delete().eq('chave', CHAVE)
  if (error) throw new Error(error.message)
}

function mensagemErroGoogle(status: number, corpo: any): string {
  const msg: string = corpo?.error?.message || ''
  if (status === 404) return 'agenda não encontrada. Confira o ID e se ela está pública'
  if (status === 403 && /not been used|disabled/i.test(msg)) return 'a Google Calendar API não está ativada no projeto da chave'
  const motivo: string = corpo?.error?.details?.find((d: any) => d?.reason)?.reason || ''
  if (status === 403 && /REFERRER/i.test(motivo + msg)) return 'a chave não está liberada para o endereço do portal (restrição de sites no Google Cloud)'
  if (status === 403 && /ACCESS_DENIED|SERVICE_BLOCKED|SERVICE_DISABLED|BLOCKED/.test(motivo)) return 'a chave não tem acesso à Google Calendar API. Ative a API no projeto da chave e confira as restrições dela'
  if (status === 400 && /API key/i.test(msg)) return 'a chave de API é inválida'
  if (status === 403) return 'sem permissão. A agenda precisa estar pública e a chave liberada para a Calendar API'
  return msg || `erro ${status} do Google`
}

async function buscarAgenda(apiKey: string, agendaId: string, de: string, ate: string) {
  const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(agendaId)}/events`)
  url.searchParams.set('key', apiKey)
  url.searchParams.set('timeMin', de)
  url.searchParams.set('timeMax', ate)
  url.searchParams.set('singleEvents', 'true')
  url.searchParams.set('orderBy', 'startTime')
  url.searchParams.set('maxResults', '250')
  url.searchParams.set('timeZone', FUSO)
  // A chave é restrita por site no Google Cloud (só aceita pedidos "vindos" do portal),
  // então o servidor informa o endereço do portal no cabeçalho Referer.
  const res = await fetch(url, { cache: 'no-store', headers: { Referer: REFERER } })
  const corpo = await res.json().catch(() => null)
  if (!res.ok) throw new Error(mensagemErroGoogle(res.status, corpo))
  return (corpo?.items ?? []) as any[]
}

/** Compromissos entre duas datas (ISO). Qualquer membro da equipe pode ver. */
export async function eventosAgenda(de: string, ate: string): Promise<ResultadoAgenda> {
  await requireEquipe()
  const c = await lerConfig()
  if (!c) return { ok: false, motivo: 'nao_configurada' }

  const eventos: EventoAgenda[] = []
  const avisos: string[] = []
  const resultados = await Promise.allSettled(c.agendas.map(id => buscarAgenda(c.apiKey, id, de, ate)))
  resultados.forEach((r, i) => {
    if (r.status === 'rejected') { avisos.push(`${c.agendas[i]}: ${(r.reason as Error).message}`); return }
    r.value.forEach(ev => {
      if (ev.status === 'cancelled') return
      const diaTodo = !!ev.start?.date
      eventos.push({
        id: `${i}-${ev.id}`,
        titulo: ev.summary || '(sem título)',
        inicio: ev.start?.dateTime || ev.start?.date,
        fim: ev.end?.dateTime || ev.end?.date,
        diaTodo,
        local: ev.location || undefined,
        link: ev.htmlLink || undefined,
        agenda: i,
      })
    })
  })

  if (eventos.length === 0 && avisos.length === c.agendas.length) {
    return { ok: false, motivo: 'erro', mensagem: avisos.join(' · ') }
  }
  eventos.sort((a, b) => a.inicio.localeCompare(b.inicio))
  return { ok: true, eventos, avisos }
}
