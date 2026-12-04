'use client'

// Quem da equipe está online agora, ausente ou fora (e há quanto tempo).
// - Online/ausente: Realtime Presence do Supabase (canal "presenca-equipe"), sem tabela.
//   Cada aba aberta de um painel entra no canal; a pessoa está online se alguma aba dela estiver em uso.
// - Ausente: painel aberto, mas sem mexer (mouse, teclado, toque) ou com a aba escondida há mais de 5 minutos.
// - "Visto há X": perfis_equipe.visto_em, atualizado a cada minuto enquanto a pessoa está ativa.
// <PresencaEquipe /> fica montado uma vez em cada painel; o chat lê o estado com useStatusEquipe().

import { useEffect, useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase-browser'
import { marcarPresenca } from '@/actions/presenca'
import { rotuloQuando } from '@/lib/instrucoes'

export type StatusPresenca = 'online' | 'ausente' | 'offline'

const AUSENTE_APOS = 5 * 60 * 1000
const BATIDA = 60 * 1000          // de quanto em quanto tempo grava o "visto por último"

// Estado compartilhado (id do membro -> online/ausente); quem não está no mapa está offline
const VAZIO: Record<string, 'online' | 'ausente'> = {}
let estado = VAZIO
const ouvintes = new Set<() => void>()
const definir = (n: typeof estado) => { estado = n; ouvintes.forEach(f => f()) }
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }

export function useStatusEquipe() {
  return useSyncExternalStore(assinar, () => estado, () => VAZIO)
}

export function statusDe(mapa: Record<string, 'online' | 'ausente'>, id: string): StatusPresenca {
  return mapa[id] || 'offline'
}

/** Texto curto: "Online", "Ausente há 12 min", "Visto há 3 min", "Visto ontem às 18:40". */
export function rotuloPresenca(status: StatusPresenca, vistoEm?: string | null): string {
  if (status === 'online') return 'Online'
  const quando = (() => {
    if (!vistoEm) return ''
    const min = Math.floor((Date.now() - new Date(vistoEm).getTime()) / 60000)
    if (min < 1) return 'agora há pouco'
    if (min < 60) return `há ${min} min`
    const r = rotuloQuando(vistoEm)
    return r ? r.charAt(0).toLowerCase() + r.slice(1) : ''
  })()
  if (status === 'ausente') return quando ? `Ausente ${quando}` : 'Ausente'
  return quando ? `Visto ${quando}` : 'Offline'
}

const COR: Record<StatusPresenca, string> = { online: 'bg-green-500', ausente: 'bg-amber-400', offline: 'bg-zinc-300 dark:bg-zinc-600' }

/** Bolinha de status para pôr no canto da foto (o pai precisa ser relative). */
export function BolinhaPresenca({ status, tamanho = 11, className = '' }: { status: StatusPresenca; tamanho?: number; className?: string }) {
  return (
    <span aria-hidden="true" style={{ width: tamanho, height: tamanho }}
      className={`absolute bottom-0 right-0 rounded-full ring-2 ring-white dark:ring-zinc-900 ${COR[status]} ${className}`} />
  )
}

/** Liga a presença da pessoa logada. Montar uma vez por painel. */
export function PresencaEquipe() {
  useEffect(() => {
    const supabase = createClient()
    let vivo = true
    let canal: RealtimeChannel | null = null
    let ultimaAtividade = Date.now()
    let ultimaBatida = 0
    let status: 'online' | 'ausente' = 'online'

    const calcular = () => (Date.now() - ultimaAtividade > AUSENTE_APOS ? 'ausente' : 'online') as typeof status
    const bater = () => { ultimaBatida = Date.now(); marcarPresenca().catch(() => {}) }
    const avaliar = () => {
      const novo = calcular()
      if (novo !== status) { status = novo; canal?.track({ status }).catch(() => {}) }
      if (status === 'online' && Date.now() - ultimaBatida >= BATIDA) bater()
    }
    // Qualquer uso da tela conta como atividade (aba escondida não recebe esses eventos)
    const atividade = () => {
      ultimaAtividade = Date.now()
      if (status === 'ausente') avaliar()
    }
    const aoMudarAba = () => { if (document.visibilityState === 'visible') atividade() }
    const eventos = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    eventos.forEach(e => window.addEventListener(e, atividade, { passive: true }))
    document.addEventListener('visibilitychange', aoMudarAba)
    const t = setInterval(avaliar, 20000)

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!vivo || !user) return
      canal = supabase.channel('presenca-equipe', { config: { presence: { key: user.id } } })
      canal
        .on('presence', { event: 'sync' }, () => {
          const st = canal!.presenceState<{ status?: string }>()
          const n: Record<string, 'online' | 'ausente'> = {}
          for (const [id, abas] of Object.entries(st)) n[id] = abas.some(a => a.status === 'online') ? 'online' : 'ausente'
          definir(n)
        })
        .subscribe((s) => {
          if (s !== 'SUBSCRIBED') return
          status = calcular()
          canal?.track({ status }).catch(() => {})
          if (status === 'online') bater()
        })
    })

    return () => {
      vivo = false
      clearInterval(t)
      eventos.forEach(e => window.removeEventListener(e, atividade))
      document.removeEventListener('visibilitychange', aoMudarAba)
      if (canal) supabase.removeChannel(canal)
      definir(VAZIO)
    }
  }, [])
  return null
}
