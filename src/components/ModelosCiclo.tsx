'use client'

import {useEffect, useState} from 'react'
import {toast} from 'sonner'
import {lerModelos, gravarModelo} from '@/actions/modelos'
import type {ItemModelo, Modelo} from '@/lib/ciclos'

type Linha = ItemModelo & {id:number}
const sugestoes = [8,12,16].map(n=>({
  id:String(n), nome:n+' conteúdos',
  itens:Array.from({length:n},(_,i)=>({titulo:'Conteúdo '+(i+1),roteiro:''}))
}))

export function ModelosCiclo({itens,aplicar}:{itens:Linha[], aplicar:(itens:Linha[])=>void}) {
  const [modelos,setModelos] = useState<Modelo[]>([])
  const [id,selecionar] = useState('')
  const [nome,renomear] = useState('')
  const [ocupado,aguardar] = useState(true)
  useEffect(()=>{
    lerModelos().then(setModelos).catch(()=>toast.error('Falha ao consultar modelos.')).finally(()=>aguardar(false))
  },[])
  const atual = modelos.find(m=>m.id===id)
  function trocar(valor:string) {
    const escolhido = [...sugestoes,...modelos].find(m=>m.id===valor)
    if(itens.some(i=>i.titulo || i.roteiro) && !confirm('Substituir os roteiros do formulário?')) return
    selecionar(valor)
    renomear(escolhido?.nome || '')
    aplicar((escolhido?.itens || [{titulo:'',roteiro:''}]).map((item,i)=>({...item,id:i+1})))
  }
  async function salvar(modo:'novo'|'editar'|'excluir') {
    if(modo!=='excluir' && (!nome.trim() || itens.length>100 || itens.some(i=>!i.titulo.trim())))
      return toast.error('Informe o nome do modelo e o título de cada roteiro (até 100).')
    if(modo==='excluir' && !confirm('Excluir o modelo da equipe? Os ciclos criados serão preservados.')) return
    aguardar(true)
    try {
      const modelo = modo==='excluir' && atual ? atual : {
        id:modo==='novo'?crypto.randomUUID():id,nome:nome.trim(),itens:itens.map(({titulo,roteiro})=>({titulo,roteiro}))
      }
      await gravarModelo(modelo,modo==='excluir')
      setModelos(anteriores=>[...(modo==='excluir'?[]:[modelo]),...anteriores.filter(m=>m.id!==modelo.id)])
      selecionar(modo==='excluir'?'':modelo.id)
      toast.success(modo==='excluir'?'Modelo excluído.':'Modelo salvo para a equipe.')
    } catch { toast.error('Não foi possível alterar os modelos.') }
    finally { aguardar(false) }
  }
  return <fieldset disabled={ocupado} className="flex gap-3 flex-wrap items-center rounded-xl bg-zinc-500/5 p-4 text-sm">
    <legend className="font-semibold">Modelos da equipe</legend>
    <select aria-label="Modelo do ciclo" className="rounded-lg border bg-transparent p-2 dark:bg-zinc-900" value={id} onChange={e=>trocar(e.target.value)}>
      <option value="">Criar do zero</option>
      {[...sugestoes,...modelos].map(m=><option key={m.id} value={m.id}>{m.nome}</option>)}
    </select>
    <input className="rounded-lg border bg-transparent p-2" maxLength={100} aria-label="Nome do modelo" placeholder="Nome do modelo" value={nome} onChange={e=>renomear(e.target.value)}/>
    <button type="button" className="text-brand font-medium" onClick={()=>salvar('novo')}>{atual?'Salvar cópia':'Salvar como modelo'}</button>
    {atual && <><button type="button" onClick={()=>salvar('editar')}>Atualizar modelo</button>
      <button type="button" className="text-red-500" onClick={()=>salvar('excluir')}>Excluir modelo</button></>}
  </fieldset>
}
