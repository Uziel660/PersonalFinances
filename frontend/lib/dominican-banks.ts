export const OTHER_BANK = 'Otro banco'

// Curated from the Superintendencia de Bancos' supervised entities directory.
export const DOMINICAN_FINANCIAL_INSTITUTIONS = [
  'Banco de Reservas (Banreservas)',
  'Banco Popular Dominicano',
  'Banco BHD',
  'Banco Santa Cruz',
  'Scotiabank República Dominicana',
  'Banco Promerica',
  'Banesco',
  'Banco Caribe',
  'Banco BDI',
  'Banco López de Haro',
  'Banco Vimenca',
  'Banco Ademi',
  'Banco LAFISE',
  'Banco Adopem',
  'Citibank República Dominicana',
  'Qik Banco Digital',
  'Banco Atlántico',
  'Banco BELLBANK',
  'Banco Agrícola',
  'Asociación Popular de Ahorros y Préstamos (APAP)',
  'Asociación Cibao de Ahorros y Préstamos',
  'Asociación La Nacional de Ahorros y Préstamos',
] as const

const BANK_THEMES = [
  { keywords: ['banreservas', 'reservas'], style: 'from-emerald-950 via-slate-950 to-zinc-950 border-emerald-400/30 shadow-emerald-950/30', accent: 'text-emerald-300' },
  { keywords: ['popular'], style: 'from-stone-900 via-neutral-900 to-black border-amber-500/30 shadow-amber-950/20', accent: 'text-amber-400' },
  { keywords: ['bhd'], style: 'from-orange-950 via-stone-950 to-black border-orange-400/30 shadow-orange-950/30', accent: 'text-orange-300' },
  { keywords: ['santa cruz'], style: 'from-red-950 via-zinc-950 to-black border-red-400/30 shadow-red-950/30', accent: 'text-red-300' },
  { keywords: ['scotia'], style: 'from-black via-rose-950 to-zinc-950 border-rose-500/30 shadow-black/60', accent: 'text-rose-300' },
  { keywords: ['promerica'], style: 'from-sky-950 via-slate-950 to-zinc-950 border-sky-400/30 shadow-sky-950/30', accent: 'text-sky-300' },
  { keywords: ['banesco'], style: 'from-green-950 via-zinc-950 to-black border-green-400/30 shadow-green-950/30', accent: 'text-green-300' },
  { keywords: ['caribe'], style: 'from-teal-950 via-slate-950 to-zinc-950 border-teal-400/30 shadow-teal-950/30', accent: 'text-teal-300' },
  { keywords: ['bdi'], style: 'from-amber-950 via-stone-950 to-black border-yellow-400/30 shadow-amber-950/30', accent: 'text-yellow-300' },
  { keywords: ['lopez de haro'], style: 'from-violet-950 via-slate-950 to-zinc-950 border-violet-400/30 shadow-violet-950/30', accent: 'text-violet-300' },
  { keywords: ['vimenca'], style: 'from-blue-950 via-slate-950 to-zinc-950 border-blue-400/30 shadow-blue-950/30', accent: 'text-blue-300' },
  { keywords: ['ademi'], style: 'from-cyan-950 via-slate-950 to-zinc-950 border-cyan-400/30 shadow-cyan-950/30', accent: 'text-cyan-300' },
  { keywords: ['lafise'], style: 'from-red-950 via-slate-950 to-black border-red-400/30 shadow-red-950/30', accent: 'text-red-300' },
  { keywords: ['adopem'], style: 'from-orange-950 via-zinc-950 to-black border-orange-400/30 shadow-orange-950/30', accent: 'text-orange-300' },
  { keywords: ['citi'], style: 'from-blue-950 via-slate-950 to-zinc-950 border-blue-400/30 shadow-blue-950/30', accent: 'text-blue-300' },
  { keywords: ['qik'], style: 'from-purple-950 via-zinc-950 to-slate-950 border-purple-400/30 shadow-purple-950/30', accent: 'text-purple-300' },
  { keywords: ['atlantico'], style: 'from-cyan-950 via-slate-950 to-zinc-950 border-cyan-400/30 shadow-cyan-950/30', accent: 'text-cyan-300' },
  { keywords: ['bellbank'], style: 'from-indigo-950 via-slate-950 to-zinc-950 border-indigo-400/30 shadow-indigo-950/30', accent: 'text-indigo-300' },
  { keywords: ['agricola'], style: 'from-lime-950 via-stone-950 to-zinc-950 border-lime-400/30 shadow-lime-950/30', accent: 'text-lime-300' },
  { keywords: ['asociacion popular', 'apap'], style: 'from-orange-950 via-slate-950 to-zinc-950 border-orange-400/30 shadow-orange-950/30', accent: 'text-orange-300' },
  { keywords: ['cibao'], style: 'from-sky-950 via-slate-950 to-zinc-950 border-sky-400/30 shadow-sky-950/30', accent: 'text-sky-300' },
  { keywords: ['nacional'], style: 'from-teal-950 via-slate-950 to-zinc-950 border-teal-400/30 shadow-teal-950/30', accent: 'text-teal-300' },
]

function normalizeBankName(bankName: string) {
  return bankName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

export function isKnownDominicanInstitution(bankName: string) {
  return DOMINICAN_FINANCIAL_INSTITUTIONS.includes(bankName as typeof DOMINICAN_FINANCIAL_INSTITUTIONS[number])
}

export function getBankTheme(bankName: string, cardType: 'debit' | 'credit' | 'savings') {
  const normalizedName = normalizeBankName(bankName)
  const theme = BANK_THEMES.find(({ keywords }) => keywords.some((keyword) => normalizedName.includes(keyword)))

  return theme ?? {
    style: 'from-zinc-900 via-slate-900 to-black border-zinc-700/50 shadow-zinc-950/40',
    accent: cardType === 'credit' ? 'text-amber-400' : 'text-sky-400',
  }
}
