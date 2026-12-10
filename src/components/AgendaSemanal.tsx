'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, MapPin, AlertTriangle } from 'lucide-react'
import { eventosAgenda, type EventoAgenda, type ResultadoAgenda } from '@/actions/agenda'

// Agenda dos gestores (segunda a domingo) lida do Google Agenda. Só leitura.
// Só aparece para admin: para os outros, o servidor responde 'sem_acesso' e nada é mostrado.
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
// Mesmas cores das agendas no Google Agenda (o arquivo iCal não traz a cor, então vai pelo nome)
const COR_DO_GOOGLE: Record<string, string> = {
  'AGENDAMENTOS': '#616161',        // grafite
  'ANIVERSARIOS': '#0B8043',        // manjericão
  'AUDIOVISUAL': '#7986CB',         // lavanda
  'COMPROMISSOS THA/THI/GB': '#039BE5', // pavão
  'PAGAMENTOS': '#D50000',          // tomate
  'SOCIAL MEDIA': '#F4511E',        // tangerina
  'TAREFAS': '#8E24AA',             // uva
  'TRAFEGO PAGO': '#8E24AA',        // uva
  'FERIADOS NO BRASIL': '#D50000',  // tomate
}
// Para uma agenda nova que ainda não está na lista acima
const CORES_RESERVA = ['#33B679', '#F6BF26', '#E67C73', '#3F51B5', '#009688', '#795548']
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()
const corDaAgenda = (nome: string | undefined, i: number) => COR_DO_GOOGLE[semAcento(nome || '')] || CORES_RESERVA[i % CORES_RESERVA.length]

const chaveDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const segundaDe = (d: Date) => {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7))
  return s
}
const somaDias = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Em que dias da semana o compromisso aparece (dia todo pode ocupar vários; o fim do Google é exclusivo)
function diasDoEvento(ev: EventoAgenda): string[] {
  if (!ev.diaTodo) return [chaveDia(new Date(ev.inicio))]
  const [a, m, d] = ev.inicio.split('-').map(Number)
  const [a2, m2, d2] = ev.fim.split('-').map(Number)
  const ini = new Date(a, m - 1, d), fim = new Date(a2, m2 - 1, d2)
  const dias: string[] = []
  for (let x = ini; x < fim && dias.length < 31; x = somaDias(x, 1)) dias.push(chaveDia(x))
  return dias.length ? dias : [chaveDia(ini)]
}

export function AgendaSemanal({ theme = 'light' }: { theme?: 'light' | 'dark' }) {
  const [semana, setSemana] = useState(() => segundaDe(new Date()))
  const [res, setRes] = useState<ResultadoAgenda | null>(null)
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let vivo = true
    setCarregando(true)
    eventosAgenda(semana.toISOString(), somaDias(semana, 7).toISOString())
      .then(r => { if (vivo) setRes(r) })
      .catch(() => { if (vivo) setRes({ ok: false, motivo: 'erro', mensagem: 'não foi possível falar com o servidor' }) })
      .finally(() => { if (vivo) setCarregando(false) })
    return () => { vivo = false }
  }, [semana])

  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => somaDias(semana, i)), [semana])

  // Celular: os dias ficam lado a lado com rolagem lateral; ao abrir, já leva até o dia de hoje
  const trilho = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = trilho.current
    if (!el || !res?.ok || el.scrollWidth <= el.clientWidth) return
    const alvo = el.querySelector<HTMLElement>('[data-hoje="1"]')
    el.scrollTo({ left: alvo ? alvo.offsetLeft : 0 })
  }, [res, semana])

  // Dica de rolagem: os dias com mais compromissos do que cabem descem um pouco e voltam,
  // para o gestor perceber que tem mais coisa ali dentro (ao abrir e ao trocar de semana)
  useEffect(() => {
    const el = trilho.current
    if (!el || !res?.ok) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timers: number[] = []
    timers.push(window.setTimeout(() => {
      const cheias = Array.from(el.querySelectorAll<HTMLElement>('[data-lista]')).filter(l => l.scrollHeight > l.clientHeight + 4 && l.scrollTop === 0)
      cheias.forEach(l => l.scrollTo({ top: Math.min(56, l.scrollHeight - l.clientHeight), behavior: 'smooth' }))
      timers.push(window.setTimeout(() => cheias.forEach(l => l.scrollTo({ top: 0, behavior: 'smooth' })), 650))

      // Celular: a semana anda um pouco para o lado e volta, mostrando que dá para arrastar os dias
      if (el.scrollWidth > el.clientWidth + 4) {
        const inicio = el.scrollLeft
        const resto = el.scrollWidth - el.clientWidth - inicio
        const passo = resto > 20 ? Math.min(70, resto) : -Math.min(70, inicio) // no domingo, espia para trás
        el.style.scrollSnapType = 'none' // sem isso o encaixe dos dias puxa de volta na hora
        el.scrollTo({ left: inicio + passo, behavior: 'smooth' })
        timers.push(window.setTimeout(() => el.scrollTo({ left: inicio, behavior: 'smooth' }), 650))
        timers.push(window.setTimeout(() => { el.style.scrollSnapType = '' }, 1400))
      }
    }, 700))
    return () => { timers.forEach(t => clearTimeout(t)); el.style.scrollSnapType = '' }
  }, [res, semana])
  const porDia = useMemo(() => {
    const mapa: Record<string, EventoAgenda[]> = {}
    if (res?.ok) res.eventos.forEach(ev => diasDoEvento(ev).forEach(k => { (mapa[k] ||= []).push(ev) }))
    return mapa
  }, [res])

  const hoje = chaveDia(new Date())
  const ehEstaSemana = chaveDia(semana) === chaveDia(segundaDe(new Date()))
  const fimSemana = somaDias(semana, 6)
  const intervalo = `${semana.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} – ${fimSemana.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}`.replace(/\./g, '')

  const card = theme === 'dark' ? 'bg-zinc-900 border-zinc-700' : 'bg-white border-zinc-200'
  const linha = theme === 'dark' ? 'border-zinc-800' : 'border-zinc-100'
  const btnNav = `w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors ${theme === 'dark' ? 'hover:bg-zinc-800 text-zinc-300' : 'hover:bg-zinc-100 text-zinc-500'}`

  const naoConfigurada = res && !res.ok && res.motivo === 'nao_configurada'

  if (res && !res.ok && res.motivo === 'sem_acesso') return null

  return (
    <section className={`border rounded-2xl ${card}`}>
      <div className={`flex items-center gap-3 px-4 md:px-5 py-3 border-b ${linha}`}>
        <span className="w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 bg-brand-soft text-brand"><CalendarDays size={16} /></span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-tight">Agenda da semana</h2>
          <p className="text-xs text-zinc-500 capitalize">{intervalo}</p>
        </div>
        {!naoConfigurada && (
          <div className="ml-auto flex items-center gap-1">
            {!ehEstaSemana && <button type="button" onClick={() => setSemana(segundaDe(new Date()))} className={`px-2.5 h-8 rounded-lg text-[13px] font-medium ${theme === 'dark' ? 'hover:bg-zinc-800 text-zinc-300' : 'hover:bg-zinc-100 text-zinc-600'}`}>Hoje</button>}
            <button type="button" aria-label="Semana anterior" title="Semana anterior" onClick={() => setSemana(s => somaDias(s, -7))} className={btnNav}><ChevronLeft size={17} /></button>
            <button type="button" aria-label="Próxima semana" title="Próxima semana" onClick={() => setSemana(s => somaDias(s, 7))} className={btnNav}><ChevronRight size={17} /></button>
          </div>
        )}
      </div>

      {carregando && !res ? (
        <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-zinc-500"><Loader2 size={16} className="animate-spin" /> Carregando agenda…</div>
      ) : naoConfigurada ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-5 py-5">
          <p className="text-[13px] text-zinc-500 flex-1">Agenda ainda não ligada no servidor ({res?.mensagem}).</p>
        </div>
      ) : res && !res.ok ? (
        <div className="flex items-start gap-2 px-5 py-5 text-[13px] text-red-600 dark:text-red-400">
          <AlertTriangle size={16} className="shrink-0 mt-px" /> Não deu para ler a agenda: {res.mensagem}
        </div>
      ) : (
        <>
          {res?.ok && res.agendas.length > 1 && (
            <div className={`flex lg:flex-wrap items-center gap-x-3.5 gap-y-1.5 px-4 md:px-5 py-2.5 border-b ${linha} text-xs text-zinc-500 overflow-x-auto no-scrollbar whitespace-nowrap`}>
              {res.agendas.map((nome, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 shrink-0"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: corDaAgenda(nome, i) }} />{nome}</span>
              ))}
            </div>
          )}
          <div ref={trilho} className={`relative flex overflow-x-auto snap-x snap-mandatory no-scrollbar lg:grid lg:grid-cols-7 lg:overflow-visible divide-x ${theme === 'dark' ? 'divide-zinc-800' : 'divide-zinc-100'} ${carregando ? 'opacity-60' : ''} transition-opacity`}>
            {dias.map((d, i) => {
              const k = chaveDia(d)
              const evs = porDia[k] || []
              const ehHoje = k === hoje
              return (
                <div key={k} data-hoje={ehHoje ? '1' : undefined} className={`w-[76%] sm:w-[44%] shrink-0 snap-start lg:w-auto px-3 py-2.5 min-h-[132px] ${ehHoje ? (theme === 'dark' ? 'bg-brand/10' : 'bg-brand-soft/30') : ''}`}>
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className={`text-[11px] font-semibold uppercase tracking-wider ${ehHoje ? 'text-brand' : 'text-zinc-400'}`}>{DIAS[i]}</span>
                    <span className={`text-[13px] font-semibold w-6 h-6 inline-flex items-center justify-center rounded-full ${ehHoje ? 'bg-brand text-white' : ''}`}>{d.getDate()}</span>
                  </div>
                  {evs.length === 0 && <p className="text-xs text-zinc-400">Livre</p>}
                  {/* Altura máxima de uns 4 compromissos; passou disso, rola dentro do próprio dia */}
                  <div data-lista className="space-y-1.5 max-h-[244px] overflow-y-auto overscroll-contain pr-1 -mr-1 [scrollbar-width:thin]">
                    {evs.map(ev => {
                      const nomeAgenda = res?.ok ? res.agendas[ev.agenda] : undefined
                      // Cartão inteiro na cor da agenda, como no Google Agenda
                      return (
                        <div key={ev.id + k} title={[ev.titulo, ev.local, nomeAgenda].filter(Boolean).join(' · ')}
                          className="rounded-lg px-2 py-1.5 text-xs text-white shadow-sm" style={{ backgroundColor: corDaAgenda(nomeAgenda, ev.agenda) }}>
                          <div className="font-semibold leading-snug break-words">{ev.titulo}</div>
                          <div className="opacity-90 tabular-nums mt-0.5">{ev.diaTodo ? 'Dia todo' : `${hora(ev.inicio)} – ${hora(ev.fim)}`}</div>
                          {ev.local && <div className="flex items-start gap-1 opacity-90 mt-0.5 break-words"><MapPin size={11} className="shrink-0 mt-px" /><span>{ev.local}</span></div>}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
          {res?.ok && res.avisos.length > 0 && (
            <p className={`flex items-start gap-1.5 px-5 py-2.5 border-t ${linha} text-xs text-amber-600 dark:text-amber-400`}><AlertTriangle size={13} className="shrink-0 mt-px" /> Algumas agendas não foram lidas: {res.avisos.join(' · ')}</p>
          )}
        </>
      )}
    </section>
  )
}
