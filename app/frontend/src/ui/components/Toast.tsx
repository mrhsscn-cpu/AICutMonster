import React, { useEffect, useRef } from 'react'

export const ToastContainer: React.FC<{ toasts: any[]; removeToast: (id: string)=> void }>
 = ({ toasts, removeToast }) => {
  const scheduledRef = useRef<Set<string>>(new Set())
  const timersRef = useRef<Map<string, any>>(new Map())

  useEffect(() => {
    toasts.forEach(t => {
      if (!scheduledRef.current.has(t.id)) {
        scheduledRef.current.add(t.id)
        const timer = setTimeout(() => {
          removeToast(t.id)
          scheduledRef.current.delete(t.id)
          timersRef.current.delete(t.id)
        }, 3000)
        timersRef.current.set(t.id, timer)
      }
    })
    const ids = new Set(toasts.map(t => t.id))
    timersRef.current.forEach((timer, id) => {
      if (!ids.has(id)) { clearTimeout(timer); timersRef.current.delete(id); scheduledRef.current.delete(id) }
    })
  }, [toasts, removeToast])

  useEffect(() => {
    return () => { timersRef.current.forEach((t)=> clearTimeout(t)); timersRef.current.clear(); scheduledRef.current.clear() }
  }, [])

  return (
    <div className="fixed top-4 right-4 z-50 space-y-2">
      {toasts.map(t => (
        <div key={t.id} className={`px-3 py-2 rounded shadow text-sm text-white ${t.type==='error'?'bg-red-600': t.type==='success'?'bg-emerald-600': t.type==='warning'?'bg-amber-600':'bg-gray-800'}`}>
          <div className="flex items-center gap-3">
            <span>{t.message}</span>
            <button className="opacity-70 hover:opacity-100" onClick={()=> { const tm = timersRef.current.get(t.id); if (tm) clearTimeout(tm); timersRef.current.delete(t.id); scheduledRef.current.delete(t.id); removeToast(t.id) }}>关闭</button>
          </div>
        </div>
      ))}
    </div>
  )
}
