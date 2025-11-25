import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, XCircle, X } from 'lucide-react';
import { ToastMessage } from '../types';

export const ToastContainer: React.FC<{ toasts: ToastMessage[]; removeToast: (id: string) => void }> = ({ toasts, removeToast }) => {
  return (
    <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[200] flex flex-col gap-3 pointer-events-none">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onRemove={() => removeToast(toast.id)} />
      ))}
    </div>
  );
};

const ToastItem: React.FC<{ toast: ToastMessage; onRemove: () => void }> = ({ toast, onRemove }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      onRemove();
    }, 3000); // Auto dismiss after 3 seconds
    return () => clearTimeout(timer);
  }, [onRemove]);

  const icons = {
    success: <CheckCircle2 size={18} className="text-emerald-500" />,
    error: <XCircle size={18} className="text-red-500" />,
    warning: <AlertCircle size={18} className="text-amber-500" />,
    info: <Info size={18} className="text-blue-500" />,
  };

  const styles = {
    success: 'bg-white border-emerald-100 shadow-emerald-100/50',
    error: 'bg-white border-red-100 shadow-red-100/50',
    warning: 'bg-white border-amber-100 shadow-amber-100/50',
    info: 'bg-white border-blue-100 shadow-blue-100/50',
  };

  return (
    <div className={`
      pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border animate-in slide-in-from-top-4 fade-in duration-300
      ${styles[toast.type]} min-w-[320px] max-w-md
    `}>
      <div className="shrink-0">{icons[toast.type]}</div>
      <p className="text-sm font-medium text-gray-700 flex-1">{toast.message}</p>
      <button 
        onClick={onRemove} 
        className="text-gray-400 hover:text-gray-600 p-1 hover:bg-gray-100 rounded-full transition-colors"
      >
        <X size={14} />
      </button>
    </div>
  );
};
