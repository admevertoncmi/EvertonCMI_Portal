'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, MapPin, Settings, AlertTriangle } from 'lucide-react'
import { eventosAgenda, type EventoAgenda, type ResultadoAgenda } from '@/actions/agenda'

// Agenda da semana (segunda a domingo) lida do Google Agenda. Só leitura.
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const CORES = ['bg-brand', 'bg-blue-500', 'bg-green-500', 'bg-purple-500', 'bg-amber-500', 'bg-pink-500']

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

export function AgendaSemanal({ theme = 'light', onConfigurar }: { theme?: 'light' | 'dark'; onConfigurar?: () => void }) {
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
          <p className="text-[13px] text-zinc-500 flex-1">A agenda do Google ainda não foi ligada. Quando a chave de API for colada em Configurações, os compromissos da semana aparecem aqui.</p>
          {onConfigurar && <button type="button" onClick={onConfigurar} className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] border text-[13px] font-medium shrink-0 ${theme === 'dark' ? 'border-zinc-700 hover:bg-zinc-800' : 'border-zinc-200 hover:bg-zinc-50'}`}><Settings size={15} /> Configurar agenda</button>}
        </div>
      ) : res && !res.ok ? (
        <div className="flex items-start gap-2 px-5 py-5 text-[13px] text-red-600 dark:text-red-400">
          <AlertTriangle size={16} className="shrink-0 mt-px" /> Não deu para ler a agenda: {res.mensagem}
        </div>
      ) : (
        <>
          <div className={`grid grid-cols-1 md:grid-cols-7 md:divide-x ${theme === 'dark' ? 'md:divide-zinc-800' : 'md:divide-zinc-100'} ${carregando ? 'opacity-60' : ''} transition-opacity`}>
            {dias.map((d, i) => {
              const k = chaveDia(d)
              const evs = porDia[k] || []
              const ehHoje = k === hoje
              return (
                <div key={k} className={`px-3 py-2.5 md:min-h-[132px] border-b md:border-b-0 ${linha} last:border-b-0 ${evs.length === 0 ? 'hidden md:block' : ''}`}>
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className={`text-[11px] font-semibold uppercase tracking-wider ${ehHoje ? 'text-brand' : 'text-zinc-400'}`}>{DIAS[i]}</span>
                    <span className={`text-[13px] font-semibold w-6 h-6 inline-flex items-center justify-center rounded-full ${ehHoje ? 'bg-brand text-white' : ''}`}>{d.getDate()}</span>
                  </div>
                  <div className="space-y-1.5">
                    {evs.map(ev => (
                      <a key={ev.id + k} href={ev.link} target="_blank" rel="noopener noreferrer" title={[ev.titulo, ev.local].filter(Boolean).join(' · ')}
                        className={`block rounded-lg px-2 py-1.5 text-xs transition-colors ${theme === 'dark' ? 'bg-zinc-800/70 hover:bg-zinc-800' : 'bg-zinc-50 hover:bg-zinc-100'}`}>
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${CORES[ev.agenda % CORES.length]}`} />
                          <span className="text-zinc-500 tabular-nums shrink-0">{ev.diaTodo ? 'Dia todo' : hora(ev.inicio)}</span>
                        </div>
                        <div className="font-medium leading-snug mt-0.5 line-clamp-2">{ev.titulo}</div>
                        {ev.local && <div className="flex items-center gap-1 text-zinc-500 mt-0.5 truncate"><MapPin size={11} className="shrink-0" /><span className="truncate">{ev.local}</span></div>}
                      </a>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          {res?.ok && res.eventos.length === 0 && <p className="md:hidden px-5 py-4 text-[13px] text-zinc-500">Nenhum compromisso nesta semana.</p>}
          {res?.ok && res.avisos.length > 0 && (
            <p className={`flex items-start gap-1.5 px-5 py-2.5 border-t ${linha} text-xs text-amber-600 dark:text-amber-400`}><AlertTriangle size={13} className="shrink-0 mt-px" /> Algumas agendas não foram lidas: {res.avisos.join(' · ')}</p>
          )}
        </>
      )}
    </section>
  )
}
