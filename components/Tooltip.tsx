import React, { ReactNode } from 'react';

interface TooltipProps {
  content: string;
  children: ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

export const Tooltip: React.FC<TooltipProps> = ({ content, children, position = 'top', className = '' }) => {
  return (
    <div className={`group relative flex items-center justify-center ${className}`}>
      {children}
      <div className={`
        pointer-events-none absolute opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-[100]
        px-2.5 py-1.5 bg-gray-800 text-white text-xs font-medium rounded-md whitespace-nowrap shadow-xl border border-gray-700
        ${position === 'top' ? 'bottom-full mb-2' : ''}
        ${position === 'bottom' ? 'top-full mt-2' : ''}
        ${position === 'left' ? 'right-full mr-2' : ''}
        ${position === 'right' ? 'left-full ml-2' : ''}
      `}>
        {content}
        <div className={`
          absolute w-2 h-2 bg-gray-800 rotate-45 border-gray-700
          ${position === 'top' ? 'bottom-[-4px] left-1/2 -translate-x-1/2 border-b border-r' : ''}
          ${position === 'bottom' ? 'top-[-4px] left-1/2 -translate-x-1/2 border-t border-l' : ''}
          ${position === 'left' ? 'right-[-4px] top-1/2 -translate-y-1/2 border-t border-r' : ''}
          ${position === 'right' ? 'left-[-4px] top-1/2 -translate-y-1/2 border-b border-l' : ''}
        `}></div>
      </div>
    </div>
  );
};
