import React, { ReactNode, useMemo, useRef, useState } from 'react'

type Pos = 'top'|'bottom'|'left'|'right'|'auto'

export const Tooltip: React.FC<{ content: string; children: ReactNode; position?: Pos; className?: string }>
 = ({ content, children, position='auto', className='' }) => {
  const [hover, setHover] = useState(false)
  const [computedPos, setComputedPos] = useState<Exclude<Pos,'auto'>>('top')
  const anchorRef = useRef<HTMLDivElement>(null)

  const onMouseEnter = () => {
    setHover(true)
    const rect = anchorRef.current?.getBoundingClientRect()
    if (!rect) return
    if (position !== 'auto') { setComputedPos(position); return }
    const spaceTop = rect.top
    const spaceBottom = window.innerHeight - rect.bottom
    const spaceLeft = rect.left
    const spaceRight = window.innerWidth - rect.right
    const primary = Math.max(spaceTop, spaceBottom, spaceLeft, spaceRight)
    if (primary === spaceBottom) setComputedPos('bottom')
    else if (primary === spaceTop) setComputedPos('top')
    else if (primary === spaceRight) setComputedPos('right')
    else setComputedPos('left')
    if (spaceTop < 64 && computedPos === 'top') setComputedPos('bottom')
    if (spaceBottom < 64 && computedPos === 'bottom') setComputedPos('top')
    if (spaceLeft < 64 && computedPos === 'left') setComputedPos('right')
    if (spaceRight < 64 && computedPos === 'right') setComputedPos('left')
    try { console.log('Tooltip auto', {spaceTop, spaceBottom, spaceLeft, spaceRight, pos: computedPos}) } catch {}
  }
  const onMouseLeave = () => setHover(false)

  const posClasses = useMemo(() => {
    return {
      top: 'bottom-full mb-2',
      bottom: 'top-full mt-2',
      left: 'right-full mr-2',
      right: 'left-full ml-2',
    }[computedPos]
  }, [computedPos])

  const arrowClasses = useMemo(() => {
    return {
      top: 'bottom-[-4px] left-1/2 -translate-x-1/2 border-b border-r',
      bottom: 'top-[-4px] left-1/2 -translate-x-1/2 border-t border-l',
      left: 'right-[-4px] top-1/2 -translate-y-1/2 border-t border-r',
      right: 'left-[-4px] top-1/2 -translate-y-1/2 border-b border-l',
    }[computedPos]
  }, [computedPos])

  return (
    <div ref={anchorRef} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave} className={`group relative flex items-center justify-center ${className}`}>
      {children}
      <div className={`pointer-events-none absolute ${hover?'opacity-100':'opacity-0'} transition-opacity duration-150 z-[100] px-2.5 py-1.5 bg-gray-800 text-white text-xs font-medium rounded-md whitespace-nowrap shadow-xl border border-gray-700 ${posClasses}`}>
        {content}
        <div className={`absolute w-2 h-2 bg-gray-800 rotate-45 border-gray-700 ${arrowClasses}`}></div>
      </div>
    </div>
  )
}
