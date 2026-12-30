'use client'

// Quadro (Kanban) com arrastar e soltar feito à mão, com a mesma física do quadro da Central da Acontece:
// o cartão segue o ponteiro com atraso de mola, inclina conforme a velocidade, os vizinhos deslizam
// para abrir a vaga, o quadro rola sozinho perto das bordas e, ao soltar, o cartão voa até a vaga
// passando um pouco do ponto. No toque, é preciso segurar o cartão um instante para pegar
// (assim a rolagem normal da tela continua funcionando).
// Serve para o Planner e para a Edição: quem usa decide o que cada coluna significa em `aoSoltar`.

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

export type ColunaQuadro = {
  id: string
  titulo: string
  /** classe Tailwind da bolinha da coluna, ex.: 'bg-pink-500' */
  cor: string
  /** número no topo da coluna; sem ele, mostra a quantidade de cartões */
  contagem?: number
  /** texto da coluna vazia */
  vazio?: string
}

/** O que fazer quando um cartão é solto em outra coluna */
export type DecisaoQuadro =
  /** muda de coluna; pode devolver o id que o cartão terá na coluna nova (para o brilho de pouso) */
  | { mover: () => string | void }
  /** o cartão volta para onde estava; `depois` roda quando ele pousar (ex.: abrir uma janela) */
  | { voltar: true; aviso?: string; depois?: () => void }

type CartaoBase = { id: string; coluna: string }

type Props<T extends CartaoBase> = {
  colunas: ColunaQuadro[]
  cartoes: T[]
  renderCartao: (c: T) => React.ReactNode
  rotulo: (c: T) => string
  aoSoltar: (c: T, para: string, de: string) => DecisaoQuadro
  aoAbrir: (c: T) => void
  /** coluna para onde o quadro rola (ex.: quando a pessoa escolhe uma etapa no menu) */
  colunaEmFoco?: string
  dark?: boolean
  /** quantos cartões aparecem por coluna antes de a coluna ganhar rolagem própria */
  maxVisiveis?: number
}

type Vaga = { coluna: string; antesDe: string | null }

type Arraste = {
  id: string
  el: HTMLElement
  x0: number; y0: number; x: number; y: number
  toque: boolean
  armado: boolean
  comecou: boolean
  segurar?: ReturnType<typeof setTimeout>
  // depois que começa
  de?: string
  ox?: number; oy?: number; px?: number; py?: number; lpx?: number; rot?: number
  rect0?: DOMRect
  antesDe0?: string | null
  fantasma?: HTMLElement
  raf?: number
  rolagemV?: HTMLElement | null
  sl0?: number; st0?: number
  lista0?: HTMLElement | null; lt0?: number
  terminou?: boolean
}

const SELETOR_INTERATIVO = 'button, a, input, textarea, select, label, [data-sem-arraste]'

const reduzirMovimento = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Primeiro ancestral com rolagem vertical (o <main> do painel, ou a própria página)
function rolagemVertical(el: HTMLElement | null): HTMLElement | null {
  let p = el?.parentElement || null
  while (p) {
    const oy = getComputedStyle(p).overflowY
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p
    p = p.parentElement
  }
  return (document.scrollingElement as HTMLElement) || null
}

export function QuadroKanban<T extends CartaoBase>({ colunas, cartoes, renderCartao, rotulo, aoSoltar, aoAbrir, colunaEmFoco, dark, maxVisiveis = 3 }: Props<T>) {
  const raizRef = useRef<HTMLDivElement>(null)
  const vagaElRef = useRef<HTMLDivElement>(null)
  const dgRef = useRef<Arraste | null>(null)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [vaga, setVagaState] = useState<Vaga | null>(null)
  const vagaRef = useRef<Vaga | null>(null)
  const [alturaVaga, setAlturaVaga] = useState(0)
  const [pousou, setPousou] = useState<string | null>(null)
  // posições dos cartões antes de a vaga mudar, para os vizinhos deslizarem (FLIP)
  const antesRef = useRef<Map<string, DOMRect> | null>(null)

  // Sempre a versão mais nova das props dentro dos ouvintes do documento
  const props = useRef({ cartoes, aoSoltar, aoAbrir })
  props.current = { cartoes, aoSoltar, aoAbrir }

  const setVaga = (v: Vaga | null) => { vagaRef.current = v; setVagaState(v) }

  const cartoesNaTela = () => Array.from(raizRef.current?.querySelectorAll<HTMLElement>('[data-cartao]') || [])

  // Vizinhos deslizam até o lugar novo em vez de pular
  useLayoutEffect(() => {
    const antes = antesRef.current
    antesRef.current = null
    if (!antes || reduzirMovimento()) return
    cartoesNaTela().forEach(el => {
      const a = antes.get(el.dataset.cartao!)
      if (!a || el.dataset.cartao === dgRef.current?.id) return
      const b = el.getBoundingClientRect()
      const dx = a.left - b.left, dy = a.top - b.top
      if (!dx && !dy) return
      el.style.transition = 'none'
      el.style.transform = `translate(${dx}px,${dy}px)`
      el.getBoundingClientRect()
      el.style.transition = 'transform .26s cubic-bezier(.2,.9,.25,1)'
      el.style.transform = ''
      el.addEventListener('transitionend', () => { el.style.transition = '' }, { once: true })
    })
  }, [vaga])

  // Rola o quadro até a coluna escolhida fora dele (menu do Planner, abas de etapa)
  useEffect(() => {
    if (!colunaEmFoco) return
    const box = raizRef.current
    const col = box?.querySelector<HTMLElement>(`[data-coluna="${colunaEmFoco}"]`)
    if (!box || !col || box.scrollWidth <= box.clientWidth) return
    box.scrollTo({ left: col.offsetLeft - box.offsetLeft - 16, behavior: reduzirMovimento() ? 'auto' : 'smooth' })
  }, [colunaEmFoco])

  const posicionarVaga = useCallback((x: number, y: number) => {
    const dg = dgRef.current
    if (!dg) return
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    const col = el?.closest<HTMLElement>('[data-coluna]')
    if (!col || !raizRef.current?.contains(col)) return
    const coluna = col.dataset.coluna!
    let antesDe: string | null = null
    for (const c of Array.from(col.querySelectorAll<HTMLElement>('[data-cartao]'))) {
      if (c.dataset.cartao === dg.id) continue
      const r = c.getBoundingClientRect()
      if (y < r.top + r.height / 2) { antesDe = c.dataset.cartao!; break }
    }
    const atual = vagaRef.current
    if (atual && atual.coluna === coluna && atual.antesDe === antesDe) return
    antesRef.current = new Map(cartoesNaTela().map(c => [c.dataset.cartao!, c.getBoundingClientRect()]))
    setVaga({ coluna, antesDe })
  }, [])

  const passo = useCallback(() => {
    const dg = dgRef.current
    if (!dg || !dg.comecou || !dg.fantasma) return
    const rm = reduzirMovimento()
    const tx = dg.x - dg.ox!, ty = dg.y - dg.oy!, k = rm ? 1 : 0.32
    dg.px! += (tx - dg.px!) * k
    dg.py! += (ty - dg.py!) * k
    const vx = dg.px! - dg.lpx!
    dg.lpx = dg.px
    dg.rot! += ((rm ? 0 : Math.max(-9, Math.min(9, vx * 0.8))) - dg.rot!) * 0.2
    dg.fantasma.style.transform = `translate(${dg.px}px,${dg.py}px) rotate(${dg.rot!.toFixed(2)}deg) scale(${rm ? 1 : 1.04})`

    // Rolagem automática perto das bordas: para os lados no quadro, para cima e para baixo na página
    const borda = 70
    const box = raizRef.current
    if (box && box.scrollWidth > box.clientWidth) {
      const b = box.getBoundingClientRect()
      if (dg.x < b.left + borda) box.scrollLeft -= Math.ceil((b.left + borda - dg.x) / 6)
      else if (dg.x > b.right - borda) box.scrollLeft += Math.ceil((dg.x - (b.right - borda)) / 6)
    }
    // dentro da coluna (que tem rolagem própria): perto do topo ou do pé da lista, ela rola
    const sob = document.elementFromPoint(dg.x, dg.y) as HTMLElement | null
    const lista = sob?.closest<HTMLElement>('[data-coluna]')?.querySelector<HTMLElement>('[data-lista]')
    let rolouLista = false
    if (lista && lista.scrollHeight > lista.clientHeight) {
      const l = lista.getBoundingClientRect(), bordaL = 48
      if (dg.y < l.top + bordaL && dg.y > l.top - 40 && lista.scrollTop > 0) { lista.scrollTop -= Math.ceil((l.top + bordaL - dg.y) / 5); rolouLista = true }
      else if (dg.y > l.bottom - bordaL && dg.y < l.bottom + 40 && lista.scrollTop < lista.scrollHeight - lista.clientHeight) { lista.scrollTop += Math.ceil((dg.y - (l.bottom - bordaL)) / 5); rolouLista = true }
    }
    const v = dg.rolagemV
    if (v && !rolouLista) {
      const pagina = v === document.scrollingElement
      const topo = pagina ? 0 : v.getBoundingClientRect().top
      const base = pagina ? window.innerHeight : v.getBoundingClientRect().bottom
      if (dg.y < topo + borda) v.scrollTop -= Math.ceil((topo + borda - dg.y) / 6)
      else if (dg.y > base - borda) v.scrollTop += Math.ceil((dg.y - (base - borda)) / 6)
    }
    posicionarVaga(dg.x, dg.y)
    dg.raf = requestAnimationFrame(passo)
  }, [posicionarVaga])

  // Ouvintes do documento com referência fixa (para poderem ser removidos), chamando a versão atual
  const atual = useRef<{ mover: (e: PointerEvent) => void; soltar: () => void; cancelar: () => void; tecla: (e: KeyboardEvent) => void } | null>(null)
  const ouvintes = useRef({
    mover: (e: PointerEvent) => atual.current?.mover(e),
    soltar: () => atual.current?.soltar(),
    cancelar: () => atual.current?.cancelar(),
    tecla: (e: KeyboardEvent) => atual.current?.tecla(e),
  }).current
  const tirarOuvintes = () => {
    document.removeEventListener('pointermove', ouvintes.mover)
    document.removeEventListener('pointerup', ouvintes.soltar)
    document.removeEventListener('pointercancel', ouvintes.cancelar)
    document.removeEventListener('keydown', ouvintes.tecla)
  }

  const iniciar = () => {
    const dg = dgRef.current!
    const box = raizRef.current!
    const r = dg.el.getBoundingClientRect()
    dg.el.style.transform = ''
    dg.el.style.transition = ''
    dg.comecou = true
    dg.ox = dg.x0 - r.left; dg.oy = dg.y0 - r.top
    dg.px = r.left; dg.py = r.top; dg.lpx = r.left; dg.rot = 0
    dg.rect0 = r
    dg.de = dg.el.closest<HTMLElement>('[data-coluna]')!.dataset.coluna!
    const irmaos = Array.from(dg.el.closest('[data-coluna]')!.querySelectorAll<HTMLElement>('[data-cartao]'))
    dg.antesDe0 = irmaos[irmaos.indexOf(dg.el) + 1]?.dataset.cartao ?? null
    dg.sl0 = box.scrollLeft
    dg.rolagemV = rolagemVertical(box)
    dg.st0 = dg.rolagemV?.scrollTop ?? 0
    dg.lista0 = dg.el.closest<HTMLElement>('[data-lista]')
    dg.lt0 = dg.lista0?.scrollTop ?? 0
    box.style.scrollSnapType = 'none'

    // O "fantasma" é uma cópia do cartão que flutua sobre a página
    const g = dg.el.cloneNode(true) as HTMLElement
    g.removeAttribute('data-cartao')
    g.removeAttribute('tabindex')
    g.setAttribute('aria-hidden', 'true')
    Object.assign(g.style, {
      position: 'fixed', left: '0px', top: '0px', margin: '0', zIndex: '300', pointerEvents: 'none',
      width: `${r.width}px`, transform: `translate(${r.left}px,${r.top}px)`, transition: 'none', willChange: 'transform',
      boxShadow: '0 22px 48px rgba(12,16,32,.28), 0 6px 14px rgba(12,16,32,.16)', borderRadius: '12px',
    })
    document.body.appendChild(g)
    dg.fantasma = g
    document.body.classList.add('quadro-arrastando')

    setAlturaVaga(r.height)
    setArrastando(dg.id)
    setVaga({ coluna: dg.de, antesDe: dg.antesDe0 })
    dg.raf = requestAnimationFrame(passo)
  }

  const terminar = (cancelar: boolean) => {
    const dg = dgRef.current
    if (!dg || !dg.fantasma) return
    tirarOuvintes()
    cancelAnimationFrame(dg.raf!)
    const box = raizRef.current
    const v = vagaRef.current
    const para = v?.coluna
    const cartao = props.current.cartoes.find(c => c.id === dg.id)

    let decisao: DecisaoQuadro | null = null
    if (!cancelar && cartao && para && para !== dg.de) decisao = props.current.aoSoltar(cartao, para, dg.de!)
    const vaiMover = !!decisao && 'mover' in decisao
    if (decisao && 'voltar' in decisao && decisao.aviso) toast.error(decisao.aviso)

    // Para onde o fantasma voa: a vaga nova, ou o lugar de onde o cartão saiu
    let alvo: { left: number; top: number }
    if (vaiMover && vagaElRef.current) {
      vagaElRef.current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      alvo = vagaElRef.current.getBoundingClientRect()
    } else {
      const dx = (box?.scrollLeft ?? 0) - (dg.sl0 ?? 0)
      const dy = (dg.rolagemV?.scrollTop ?? 0) - (dg.st0 ?? 0) + (dg.lista0?.scrollTop ?? 0) - (dg.lt0 ?? 0)
      alvo = { left: dg.rect0!.left - dx, top: dg.rect0!.top - dy }
      if (v && (v.coluna !== dg.de || v.antesDe !== dg.antesDe0)) {
        antesRef.current = new Map(cartoesNaTela().map(c => [c.dataset.cartao!, c.getBoundingClientRect()]))
        setVaga({ coluna: dg.de!, antesDe: dg.antesDe0 ?? null })
      }
    }

    const g = dg.fantasma
    const rm = reduzirMovimento()
    g.style.transition = rm ? 'none' : 'transform .34s cubic-bezier(.3,1.45,.5,1)'
    g.style.transform = `translate(${alvo.left}px,${alvo.top}px) rotate(0deg) scale(1)`

    const fim = () => {
      if (dg.terminou) return
      dg.terminou = true
      g.remove()
      document.body.classList.remove('quadro-arrastando')
      if (box) box.style.scrollSnapType = ''
      dgRef.current = null
      let novoId: string | void = undefined
      if (decisao && 'mover' in decisao) novoId = decisao.mover()
      setArrastando(null)
      setVaga(null)
      setPousou(vaiMover ? (novoId || dg.id) : null)
      if (decisao && 'voltar' in decisao) decisao.depois?.()
    }
    if (rm) fim()
    else { g.addEventListener('transitionend', fim, { once: true }); setTimeout(fim, 420) }
  }

  function aoMover(e: PointerEvent) {
    const dg = dgRef.current
    if (!dg) return
    dg.x = e.clientX; dg.y = e.clientY
    if (dg.comecou) return
    const d = Math.hypot(e.clientX - dg.x0, e.clientY - dg.y0)
    if (dg.toque && !dg.armado) {
      // mexeu o dedo antes de "pegar": é rolagem da tela, não arraste
      if (d > 8) { clearTimeout(dg.segurar); tirarOuvintes(); dgRef.current = null }
      return
    }
    if (d < 5) return
    iniciar()
  }
  function aoSoltarPonteiro() {
    const dg = dgRef.current
    if (!dg) return
    clearTimeout(dg.segurar)
    if (!dg.comecou) {
      dg.el.style.transform = ''
      tirarOuvintes()
      dgRef.current = null
      const c = props.current.cartoes.find(x => x.id === dg.id)
      if (c) props.current.aoAbrir(c)
      return
    }
    terminar(false)
  }
  function aoCancelar() {
    const dg = dgRef.current
    if (!dg) return
    clearTimeout(dg.segurar)
    if (dg.comecou) terminar(true)
    else { dg.el.style.transform = ''; tirarOuvintes(); dgRef.current = null }
  }
  function aoTecla(e: KeyboardEvent) {
    if (e.key === 'Escape' && dgRef.current?.comecou) terminar(true)
  }

  atual.current = { mover: aoMover, soltar: aoSoltarPonteiro, cancelar: aoCancelar, tecla: aoTecla }

  // Com o cartão pego, o dedo não rola a página (o quadro rola sozinho perto das bordas)
  useEffect(() => {
    const travar = (e: TouchEvent) => { const dg = dgRef.current; if (dg && (dg.comecou || dg.armado)) e.preventDefault() }
    document.addEventListener('touchmove', travar, { passive: false })
    return () => {
      document.removeEventListener('touchmove', travar)
      const dg = dgRef.current
      if (dg) { cancelAnimationFrame(dg.raf!); dg.fantasma?.remove(); document.body.classList.remove('quadro-arrastando') }
      tirarOuvintes()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!pousou) return
    const t = setTimeout(() => setPousou(null), 750)
    return () => clearTimeout(t)
  }, [pousou])

  // Altura de cada coluna: cabem `maxVisiveis` cartões; o resto fica na rolagem da própria coluna
  useLayoutEffect(() => {
    if (arrastando) return
    raizRef.current?.querySelectorAll<HTMLElement>('[data-lista]').forEach(l => {
      const cs = l.querySelectorAll<HTMLElement>('[data-cartao]')
      if (cs.length <= maxVisiveis) { l.style.maxHeight = ''; return }
      const ultimo = cs[maxVisiveis - 1]
      l.style.maxHeight = `${ultimo.offsetTop + ultimo.offsetHeight + 4}px`
    })
  })

  // Dica de rolagem (a mesma da agenda): ao abrir, as colunas cheias descem um pouco e voltam e,
  // no celular, o quadro anda um pouco para o lado e volta
  useEffect(() => {
    const el = raizRef.current
    if (!el || reduzirMovimento()) return
    const timers: number[] = []
    timers.push(window.setTimeout(() => {
      if (dgRef.current) return
      const cheias = Array.from(el.querySelectorAll<HTMLElement>('[data-lista]')).filter(l => l.scrollHeight > l.clientHeight + 4 && l.scrollTop === 0)
      cheias.forEach(l => l.scrollTo({ top: Math.min(56, l.scrollHeight - l.clientHeight), behavior: 'smooth' }))
      timers.push(window.setTimeout(() => cheias.forEach(l => l.scrollTo({ top: 0, behavior: 'smooth' })), 650))
      if (el.scrollWidth > el.clientWidth + 4 && getComputedStyle(el).overflowX !== 'visible') {
        const inicio = el.scrollLeft
        const resto = el.scrollWidth - el.clientWidth - inicio
        const passo = resto > 20 ? Math.min(70, resto) : -Math.min(70, inicio)
        el.style.scrollSnapType = 'none'
        el.scrollTo({ left: inicio + passo, behavior: 'smooth' })
        timers.push(window.setTimeout(() => el.scrollTo({ left: inicio, behavior: 'smooth' }), 650))
        timers.push(window.setTimeout(() => { if (!dgRef.current) el.style.scrollSnapType = '' }, 1400))
      }
    }, 700))
    return () => { timers.forEach(t => clearTimeout(t)); if (!dgRef.current) el.style.scrollSnapType = '' }
  }, [])

  const aoApertar = (e: React.PointerEvent) => {
    if (dgRef.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const alvo = e.target as HTMLElement
    if (alvo.closest(SELETOR_INTERATIVO)) return
    const el = alvo.closest<HTMLElement>('[data-cartao]')
    if (!el || !raizRef.current?.contains(el)) return
    const toque = e.pointerType !== 'mouse'
    if (!toque) e.preventDefault()
    const dg: Arraste = { id: el.dataset.cartao!, el, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, toque, armado: !toque, comecou: false }
    if (toque) {
      dg.segurar = setTimeout(() => {
        if (dgRef.current !== dg || dg.comecou) return
        dg.armado = true
        el.style.transition = 'transform .15s'
        el.style.transform = 'scale(.98)'
        navigator.vibrate?.(10)
      }, 220)
    }
    dgRef.current = dg
    document.addEventListener('pointermove', ouvintes.mover)
    document.addEventListener('pointerup', ouvintes.soltar)
    document.addEventListener('pointercancel', ouvintes.cancelar)
    document.addEventListener('keydown', ouvintes.tecla)
  }

  const vagaEl = (
    <div
      ref={vagaElRef}
      aria-hidden
      style={{ height: alturaVaga }}
      className="shrink-0 rounded-xl border-2 border-dashed border-brand/60 bg-brand-soft/40 dark:bg-brand/10"
    />
  )

  return (
    <div
      ref={raizRef}
      onPointerDown={aoApertar}
      className={`flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 scroll-px-4 md:mx-0 md:px-0 md:scroll-px-0 xl:grid xl:items-stretch ${colunas.length === 7 ? 'xl:grid-cols-[repeat(7,minmax(210px,1fr))]' : 'no-scrollbar xl:grid-cols-6 xl:overflow-visible'}`}
    >
      {colunas.map(col => {
        const itens = cartoes.filter(c => c.coluna === col.id)
        const visiveis = itens.filter(c => c.id !== arrastando)
        const aqui = vaga?.coluna === col.id
        const sobre = !!arrastando && aqui
        return (
          <section
            key={col.id}
            data-coluna={col.id}
            aria-label={col.titulo}
            className={`snap-start shrink-0 w-[84%] sm:w-[46%] md:w-[38%] lg:w-[31%] xl:w-auto min-w-0 rounded-2xl border p-2.5 flex flex-col gap-2 min-h-[200px] transition-[background-color,border-color,box-shadow] duration-150 ${sobre
              ? 'border-brand bg-brand-soft/50 dark:bg-brand/10 shadow-[0_0_0_3px_rgb(var(--brand)/0.15)]'
              : dark ? 'border-zinc-800 bg-zinc-900/50' : 'border-zinc-200 bg-zinc-100/70'}`}
          >
            <header className="flex items-center gap-2 px-1.5 pt-1 pb-1.5">
              <span className={`w-2 h-2 rounded-full shrink-0 ${col.cor}`} />
              <h3 className="text-[13.5px] font-semibold leading-tight">{col.titulo}</h3>
              <span className={`ml-auto text-[11px] font-semibold px-2 py-px rounded-full border ${dark ? 'bg-zinc-900 border-zinc-700 text-zinc-300' : 'bg-white border-zinc-200 text-zinc-500'}`}>
                {col.contagem ?? itens.length}
              </span>
            </header>

            <div data-lista className="relative flex flex-col gap-2 overflow-y-auto overscroll-contain [scrollbar-width:thin] -m-1 p-1">
            {itens.map(c => (
              <Fragment key={c.id}>
                {aqui && vaga?.antesDe === c.id && vagaEl}
                <div
                  data-cartao={c.id}
                  tabIndex={0}
                  role="button"
                  aria-label={rotulo(c)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoAbrir(c) } }}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{ display: c.id === arrastando ? 'none' : undefined, WebkitTouchCallout: 'none' } as React.CSSProperties}
                  className={`rounded-xl select-none touch-manipulation cursor-grab outline-none focus-visible:ring-2 focus-visible:ring-brand ${pousou === c.id ? 'quadro-pousou' : ''}`}
                >
                  {renderCartao(c)}
                </div>
              </Fragment>
            ))}
            {aqui && vaga?.antesDe === null && vagaEl}
            </div>
            {visiveis.length === 0 && !aqui && (
              <p className={`text-[12.5px] text-zinc-400 text-center px-3 py-6 rounded-xl border-[1.5px] border-dashed ${dark ? 'border-zinc-800' : 'border-zinc-300'}`}>
                {arrastando ? 'Solte aqui' : col.vazio || 'Nada aqui'}
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
}
