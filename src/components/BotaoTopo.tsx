'use client'

// Botões só de ícone do topo dos painéis (mesmo visual do sino de notificações):
// quando há algo novo, o botão fica destacado e mostra a bolinha vermelha com o número.

export function BotaoTopo({ icon: Icon, label, count = 0, ativo = false, onClick, theme = 'light' }: {
  icon: any; label: string; count?: number; ativo?: boolean; onClick: () => void; theme?: 'light' | 'dark' | string
}) {
  const destaque = ativo || count > 0
  return (
    <button type="button" onClick={onClick} aria-label={`${label}${count ? ` (${count} novas)` : ''}`} title={label}
      className={`relative w-9 h-9 inline-flex items-center justify-center rounded-[10px] transition-colors shrink-0 ${destaque ? 'bg-brand-soft text-brand dark:bg-brand/20 dark:text-brand-soft' : theme === 'dark' ? 'bg-zinc-800 text-zinc-300' : 'bg-zinc-100 text-zinc-500'} hover:text-brand`}>
      <Icon size={17} />
      {count > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10.5px] font-semibold inline-flex items-center justify-center">{count > 99 ? '99+' : count}</span>}
    </button>
  )
}
