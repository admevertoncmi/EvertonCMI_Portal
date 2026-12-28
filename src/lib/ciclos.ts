type Prazos = {
  data_limite_editor?: string | null
  data_limite_designer?: string | null
}

export function prazoDelegado(antes: Prazos, agora: Prazos) {
  // Apenas campos alterados nesta delegação. Em empate vale a última entrega do lote.
  return (['data_limite_editor', 'data_limite_designer'] as const)
    .map(k => agora[k] !== antes[k] ? agora[k] : null)
    .filter((v): v is string => !!v).sort().pop()
}

export function emProducaoInicial(m: {status: string, tags?: string[] | null}) {
  return m.status === 'analise_roteiro' && !!m.tags?.includes('_para_produzir')
}

export function semMarcador(tags?: string[] | null) {
  return (tags || []).filter(t => t !== '_para_produzir')
}

export function filtrarCiclos<T extends {clienteId:string, ciclo:string}>(cartoes:T[], cliente:string, ciclo:string) {
  return cartoes.filter(c => (!cliente || c.clienteId === cliente) && (!ciclo || c.ciclo === ciclo))
}

export type ItemModelo = { titulo: string, roteiro: string }
export type Modelo = { id: string, nome: string, itens: ItemModelo[] }
