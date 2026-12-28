import {describe,expect,it} from 'vitest'
import {emProducaoInicial,filtrarCiclos,prazoDelegado,semMarcador} from './ciclos'
import {prontoParaPostar} from './status-material'

describe('Planejamento de ciclos',()=>{
  const cards=[
    {clienteId:'a',ciclo:'1',itens:[1,2,3]},
    {clienteId:'a',ciclo:'2',itens:[4]},
    {clienteId:'b',ciclo:'1',itens:[5]},
  ]
  it('preserva cartões com várias subtarefas',()=>{
    expect(filtrarCiclos(cards,'a','1')).toEqual([cards[0]])
    expect(filtrarCiclos(cards,'a','')).toHaveLength(2)
    expect(filtrarCiclos(cards,'','')).toHaveLength(3)
  })
  it('distingue rascunho e análise preservando as outras tags',()=>{
    const tags=['_para_produzir','Campanha']
    expect(emProducaoInicial({status:'analise_roteiro',tags})).toBe(true)
    expect(emProducaoInicial({status:'analise_roteiro',tags:semMarcador(tags)})).toBe(false)
    expect(semMarcador(tags)).toEqual(['Campanha'])
  })
  it('usa a alteração mais recente mesmo quando antecipada',()=>{
    const anterior={data_limite_editor:'2026-12-25',data_limite_designer:'2026-12-30'}
    expect(prazoDelegado(anterior,{...anterior,data_limite_editor:'2026-12-21'})).toBe('2026-12-21')
    expect(prazoDelegado(anterior,anterior)).toBeUndefined()
    expect(prazoDelegado({},anterior)).toBe('2026-12-30')
  })
  it('separa posts concluídos de roteiros aprovados e arquivados',()=>{
    expect(prontoParaPostar({status:'post_aprovado'})).toBe(true)
    expect(prontoParaPostar({status:'aprovado',link_drive:'post'})).toBe(true)
    expect(prontoParaPostar({status:'roteiro_aprovado'})).toBe(false)
    expect(prontoParaPostar({status:'concluido'})).toBe(false)
  })
})
