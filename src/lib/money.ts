import { useTable } from '../sync/store'
export function useMoney() {
  const c = useTable('profiles')[0]?.currency || 'INR'
  return (n: number) => {
    try { return new Intl.NumberFormat(c === 'INR' ? 'en-IN' : undefined, { style: 'currency', currency: c, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n) } catch { return `${c} ${n}` }
  }
}
