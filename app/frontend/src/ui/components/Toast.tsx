import React from 'react'

export const ToastContainer: React.FC<{ toasts: any[]; removeToast: (id: string)=> void }>
 = ({ toasts, removeToast }) => (
  <div className="fixed top-4 right-4 z-50 space-y-2">
    {toasts.map(t => (
      <div key={t.id} className={`px-3 py-2 rounded shadow text-sm text-white ${t.type==='error'?'bg-red-600': t.type==='success'?'bg-emerald-600': t.type==='warning'?'bg-amber-600':'bg-gray-800'}`}>
        <div className="flex items-center gap-3">
          <span>{t.message}</span>
          <button className="opacity-70 hover:opacity-100" onClick={()=> removeToast(t.id)}>关闭</button>
        </div>
      </div>
    ))}
  </div>
)
