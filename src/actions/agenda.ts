'use server'

// Agenda semanal dos gestores no Início do painel admin. SÓ GESTORES (role admin) veem.
// Lê o "endereço secreto no formato iCal" do Google Agenda: funciona com a agenda privada,
// sem chave de API. O endereço é um segredo (quem tem, lê a agenda), então fica só nas
// variáveis de ambiente do servidor (.env.local e Vercel), nunca no navegador:
//   GOOGLE_AGENDA_ICAL  endereço secreto iCal (ou vários, separados por vírgula)

import ICAL from 'ical.js'
import { requireEquipe } from '@/lib/auth-guard'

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
  | { ok: true; eventos: EventoAgenda[]; agendas: string[]; avisos: string[]; motivo?: undefined; mensagem?: undefined }
  | { ok: false; motivo: 'sem_acesso' | 'nao_configurada' | 'erro'; mensagem?: string }

const enderecos = () => (process.env.GOOGLE_AGENDA_ICAL || '').split(/[,;\s]+/).map(s => s.trim()).filter(s => s.startsWith('https://'))

async function baixarIcal(url: string): Promise<string> {
  const res = await fetch(url, { cache: 'no-store' })
  if (res.status === 404) throw new Error('endereço iCal não encontrado (pode ter sido redefinido no Google)')
  if (!res.ok) throw new Error(`erro ${res.status} ao baixar a agenda`)
  return res.text()
}

const paraTexto = (t: ICAL.Time) => (t.isDate ? t.toString() : t.toJSDate().toISOString())

type AgendaLida = { nome?: string; principais: ICAL.Event[] }

// Abre o .ics: nome da agenda e compromissos (os repetidos já com as exceções ligadas)
function lerIcal(texto: string): AgendaLida {
  const raiz = new ICAL.Component(ICAL.parse(texto))
  raiz.getAllSubcomponents('vtimezone').forEach(tz => ICAL.TimezoneService.register(tz))

  const todos = raiz.getAllSubcomponents('vevent').map(v => new ICAL.Event(v))
  const principais = new Map<string, ICAL.Event>()
  todos.forEach(e => { if (!e.isRecurrenceException()) principais.set(e.uid, e) })
  todos.forEach(e => { if (e.isRecurrenceException()) principais.get(e.uid)?.relateException(e) })

  const nome = (raiz.getFirstPropertyValue('x-wr-calname') as string | null)?.trim() || undefined
  return { nome, principais: Array.from(principais.values()) }
}

// A agenda grande leva uns segundos para baixar e ler, então o servidor guarda a versão lida
// por 2 minutos: trocar de semana ou recarregar a página fica instantâneo. Mudanças no Google
// aparecem em até 2 minutos (mais o atraso do próprio Google para atualizar o endereço iCal).
const GUARDAR_POR = 2 * 60 * 1000
const guardadas = new Map<string, { em: number; leitura: Promise<AgendaLida> }>()

function lerAgenda(url: string): Promise<AgendaLida> {
  const g = guardadas.get(url)
  if (g && Date.now() - g.em < GUARDAR_POR) return g.leitura
  const leitura = baixarIcal(url).then(lerIcal)
  guardadas.set(url, { em: Date.now(), leitura })
  leitura.catch(() => guardadas.delete(url)) // erro não fica guardado
  return leitura
}

// Compromissos (já com as repetições expandidas) que caem entre de e ate
function eventosNaJanela(principais: ICAL.Event[], de: Date, ate: Date, agenda: number): EventoAgenda[] {
  const deT = ICAL.Time.fromJSDate(de, true)
  const ateT = ICAL.Time.fromJSDate(ate, true)
  const saida: EventoAgenda[] = []

  const incluir = (item: ICAL.Event, inicio: ICAL.Time, fim: ICAL.Time) => {
    if (item.component.getFirstPropertyValue('status') === 'CANCELLED') return
    if (inicio.compare(ateT) >= 0 || fim.compare(deT) <= 0) return
    saida.push({
      id: `${agenda}-${item.uid}-${inicio.toString()}`,
      titulo: item.summary === 'Busy' ? 'Ocupado' : item.summary || '(sem título)', // agenda só com disponível/ocupado
      inicio: paraTexto(inicio),
      fim: paraTexto(fim),
      diaTodo: inicio.isDate,
      local: item.location || undefined,
      agenda,
    })
  }

  principais.forEach(ev => {
    if (!ev.startDate) return
    if (!ev.isRecurring()) {
      incluir(ev, ev.startDate, ev.endDate || ev.startDate)
      return
    }
    const it = ev.iterator()
    let prox: ICAL.Time | null
    let voltas = 0
    while ((prox = it.next()) && prox.compare(ateT) < 0 && voltas++ < 20000) {
      const det = ev.getOccurrenceDetails(prox)
      incluir(det.item, det.startDate, det.endDate)
    }
  })
  return saida
}

/** Compromissos entre duas datas (ISO). Só gestores (admin). */
export async function eventosAgenda(de: string, ate: string): Promise<ResultadoAgenda> {
  try {
    const { perfil } = await requireEquipe()
    if (perfil.role !== 'admin') return { ok: false, motivo: 'sem_acesso' }
  } catch {
    return { ok: false, motivo: 'sem_acesso' }
  }

  const urls = enderecos()
  if (urls.length === 0) return { ok: false, motivo: 'nao_configurada', mensagem: 'falta GOOGLE_AGENDA_ICAL nas variáveis de ambiente do servidor' }

  const inicio = new Date(de), fim = new Date(ate)
  const eventos: EventoAgenda[] = []
  const avisos: string[] = []
  const agendas: string[] = urls.map((_, i) => `Agenda ${i + 1}`)
  const resultados = await Promise.allSettled(urls.map(u => lerAgenda(u)))
  resultados.forEach((r, i) => {
    if (r.status === 'rejected') {
      const m = (r.reason as Error)?.message || ''
      avisos.push(`agenda ${i + 1}: ${m.startsWith('endereço') || m.startsWith('erro') ? m : 'não foi possível ler o arquivo da agenda'}`)
      return
    }
    if (r.value.nome) agendas[i] = r.value.nome // nome como está no Google, para a legenda
    eventos.push(...eventosNaJanela(r.value.principais, inicio, fim, i))
  })

  if (eventos.length === 0 && avisos.length === urls.length) {
    return { ok: false, motivo: 'erro', mensagem: avisos.join(' · ') }
  }
  eventos.sort((a, b) => a.inicio.localeCompare(b.inicio))
  return { ok: true, eventos, agendas, avisos }
}
