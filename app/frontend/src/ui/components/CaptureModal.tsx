import React, { useState, useEffect, useRef, useCallback } from 'react'
import { RefreshCw, Crop, Save, X, Hand, ZoomIn, ZoomOut, Maximize, Pentagon, Crosshair } from 'lucide-react'
import { Tooltip } from './Tooltip'

type SelectionType = 'rect'|'poly'

const api: any = (window as any).pywebview?.api || null

export default function CaptureModal({ isOpen, onClose, onSave, boundWindowName }: { isOpen: boolean; onClose: ()=> void; onSave: (name: string, data: any, imageBlob: string)=> void; boundWindowName: string | null }) {
  const [templateName, setTemplateName] = useState('')
  const [activeTool, setActiveTool] = useState<SelectionType|'hand'>('rect')
  const [lastTool, setLastTool] = useState<SelectionType>('rect')
  const [scale, setScale] = useState(1)
  const [position, setPosition] = useState({ x: 0, y: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [imgSize, setImgSize] = useState({ width: 0, height: 0 })
  const [screenshotUrl, setScreenshotUrl] = useState('')
  const [selection, setSelection] = useState<any | null>(null)
  const [polyPoints, setPolyPoints] = useState<{x:number;y:number}[]>([])
  const [isPolyComplete, setIsPolyComplete] = useState(false)

  const viewportRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const mousePosRef = useRef<{x:number;y:number}>({ x: 0, y: 0 })
  const startPosRef = useRef<{x:number;y:number}>({ x: 0, y: 0 })
  const panStartRef = useRef<{x:number;y:number}>({ x: 0, y: 0 })
  const draftRectRef = useRef<SVGRectElement>(null)

  const fitImageToScreen = useCallback(() => {
    if (!viewportRef.current || imgSize.width===0) return
    const rect = viewportRef.current.getBoundingClientRect()
    const padding = 60
    const sx = (rect.width - padding)/imgSize.width
    const sy = (rect.height - padding)/imgSize.height
    const s = Math.min(sx, sy, 1)
    setScale(s)
    setPosition({ x: (rect.width - imgSize.width*s)/2, y: (rect.height - imgSize.height*s)/2 })
  }, [imgSize])

  const refreshScreenshot = async () => { try { if (!api || !boundWindowName) return; const dataUrl = await api.capture_window(boundWindowName); setScreenshotUrl(dataUrl || ''); setSelection(null); setPolyPoints([]); setIsPolyComplete(false) } catch {} }

  useEffect(() => { if (isOpen) { refreshScreenshot() } }, [isOpen])

  const toNative = (clientX: number, clientY: number) => {
    const rect = viewportRef.current!.getBoundingClientRect()
    const vx = clientX - rect.left
    const vy = clientY - rect.top
    const x = Math.floor(Math.max(0, Math.min(imgSize.width, (vx - position.x)/scale)))
    const y = Math.floor(Math.max(0, Math.min(imgSize.height, (vy - position.y)/scale)))
    return { x, y }
  }

  const updateDraftRect = (x1:number,y1:number,x2:number,y2:number) => {
    if (!draftRectRef.current) return
    const x = Math.min(x1,x2), y = Math.min(y1,y2)
    const w = Math.abs(x2-x1), h = Math.abs(y2-y1)
    draftRectRef.current.setAttribute('x', String(x))
    draftRectRef.current.setAttribute('y', String(y))
    draftRectRef.current.setAttribute('width', String(w))
    draftRectRef.current.setAttribute('height', String(h))
    draftRectRef.current.style.display = 'block'
  }

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const zoom = Math.exp(-Math.sign(e.deltaY)*0.1)
    const ns = Math.min(32, Math.max(0.1, scale*zoom))
    const rect = viewportRef.current!.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const nx = mx - (mx - position.x)*(ns/scale)
    const ny = my - (my - position.y)*(ns/scale)
    setScale(ns); setPosition({ x: nx, y: ny })
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    const isHand = activeTool==='hand' || e.button===1
    if (isHand) { setIsPanning(true); panStartRef.current = { x: e.clientX, y: e.clientY }; e.preventDefault(); return }
    if (e.button!==0) return
    const native = toNative(e.clientX, e.clientY)
    startPosRef.current = native
    setSelection(null)
    updateDraftRect(native.x, native.y, native.x, native.y)
  }
  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) { const dx = e.clientX - panStartRef.current.x; const dy = e.clientY - panStartRef.current.y; setPosition(prev=> ({ x: prev.x + dx, y: prev.y + dy })); panStartRef.current = { x: e.clientX, y: e.clientY }; return }
    const native = toNative(e.clientX, e.clientY)
    mousePosRef.current = native
    updateDraftRect(startPosRef.current.x, startPosRef.current.y, native.x, native.y)
  }
  const handleMouseUp = () => {
    if (isPanning) { setIsPanning(false); return }
    const cur = mousePosRef.current
    const st = startPosRef.current
    const x = Math.min(st.x, cur.x), y = Math.min(st.y, cur.y)
    const w = Math.abs(cur.x - st.x), h = Math.abs(cur.y - st.y)
    if (w>0 && h>0) setSelection({ x, y, width: w, height: h })
    if (draftRectRef.current) draftRectRef.current.style.display = 'none'
  }

  const handleSave = () => {
    let data
    const tool = activeTool==='hand' ? lastTool : activeTool
    if (tool==='rect' && selection) data = { rect: selection, type: 'rect' as SelectionType }
    else if (tool==='poly' && polyPoints.length>=3 && isPolyComplete) {
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
      polyPoints.forEach(p=> { if(p.x<minX) minX=p.x; if(p.y<minY) minY=p.y; if(p.x>maxX) maxX=p.x; if(p.y>maxY) maxY=p.y })
      data = { rect: { x: minX, y: minY, width: maxX-minX, height: maxY-minY }, points: polyPoints, type: 'poly' as SelectionType }
    } else return
    onSave(templateName, data, screenshotUrl); setTemplateName(''); setSelection(null); setPolyPoints([]); setIsPolyComplete(false)
  }

  if (!isOpen) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-[98vw] h-[95vh] flex flex-col rounded-xl shadow-2xl overflow-hidden relative">
        <header className="h-14 border-b flex items-center justify-between px-4 bg-gray-50 shrink-0 z-20 select-none">
          <div className="flex items-center space-x-2"><span className="font-semibold text-gray-700 flex items-center gap-2"><Crop size={18} /> 捕获工作台</span><span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded border border-blue-200">{boundWindowName || '未绑定窗口'}</span><span className="text-xs text-gray-400 font-mono ml-2">{imgSize.width} x {imgSize.height} px</span></div>
          <div className="flex items-center gap-4">
            <div className="flex bg-white border rounded-md shadow-sm p-1 gap-1">
              <Tooltip content="矩形选框"><button onClick={()=> { setActiveTool('rect'); setLastTool('rect') }} className={`p-1.5 rounded ${activeTool==='rect' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}><Crop size={18} /></button></Tooltip>
              <Tooltip content="多边形套索"><button onClick={()=> { setActiveTool('poly'); setLastTool('poly') }} className={`p-1.5 rounded ${activeTool==='poly' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}><Pentagon size={18} /></button></Tooltip>
              <div className="w-px bg-gray-200 mx-1"></div>
              <Tooltip content="抓手工具"><button onClick={()=> setActiveTool('hand')} className={`p-1.5 rounded ${activeTool==='hand' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}><Hand size={18} /></button></Tooltip>
            </div>
            <div className="flex items-center gap-2 bg-gray-100 rounded-lg p-1">
              <button onClick={()=> setScale(s=> Math.max(0.1, s*0.8))} className="p-1 hover:bg白 rounded"><ZoomOut size={16} /></button>
              <span className="text-xs font-mono w-12 text-center">{Math.round(scale*100)}%</span>
              <button onClick={()=> setScale(s=> Math.min(32, s*1.25))} className="p-1 hover:bg白 rounded"><ZoomIn size={16} /></button>
              <Tooltip content="适应屏幕"><button onClick={fitImageToScreen} className="p-1 hover:bg白 rounded text-blue-600"><Maximize size={16} /></button></Tooltip>
            </div>
            <div className="h-6 w-px bg-gray-300 mx-2"></div>
            <button onClick={onClose} className="p-2 hover:bg-red-50 text-gray-400 hover:text-red-600 rounded transition-colors"><X size={20} /></button>
          </div>
        </header>
        <div className="flex flex-1 overflow-hidden">
          <div ref={viewportRef} className="flex-1 bg-[#1e1e1e] relative overflow-hidden cursor-crosshair" onWheel={handleWheel} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}>
            <div style={{ width: imgSize.width, height: imgSize.height, transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`, transformOrigin: '0 0', imageRendering: scale>1?'pixelated':'auto' }} className="absolute shadow-2xl">
              <img ref={imageRef} src={screenshotUrl} alt="Canvas" className="w-full h-full block select-none" onLoad={(e)=> { const img=e.currentTarget; setImgSize({ width: img.naturalWidth, height: img.naturalHeight }); fitImageToScreen() }} />
              <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox={`0 0 ${imgSize.width} ${imgSize.height}`}>
                {selection && (
                  <>
                    <rect x={selection.x} y={selection.y} width={selection.width} height={selection.height} fill="rgba(59,130,246,0.2)" stroke="#3b82f6" strokeWidth={1.5/scale} vectorEffect="non-scaling-stroke" />
                    <g transform={`translate(${selection.x}, ${selection.y - (20/scale)})`}>
                      <rect width={80/scale} height={16/scale} fill="#3b82f6" rx={2/scale} />
                      <text x={40/scale} y={11/scale} textAnchor="middle" fill="white" fontSize={10/scale} fontFamily="monospace">{selection.width} x {selection.height}</text>
                    </g>
                  </>
                )}
                <rect ref={draftRectRef} display="none" fill="rgba(59,130,246,0.2)" stroke="#3b82f6" vectorEffect="non-scaling-stroke" strokeWidth={1.5/scale} />
              </svg>
            </div>
            <div className="absolute bottom-4 right-4 bg-black/80 text-white px-3 py-1.5 rounded-full text-xs font-mono pointer-events-none backdrop-blur border border-white/10 shadow-lg min-w-[120px] text-center">Ready</div>
          </div>
          <div className="w-72 bg-gray-50 border-l flex flex-col shadow-xl z-20">
            <div className="p-4 border-b bg白"><h3 className="font-bold text灰-800 text-sm mb-1">选区预览</h3><div className="w-full h-40 bg-gray-200 rounded border border-gray-300"></div></div>
            <div className="flex-1 p-4 overflow-y-auto"><label className="block text-xs font-bold text-gray-700 mb-1.5">模板名称</label><input type="text" value={templateName} onChange={(e)=> setTemplateName(e.target.value)} placeholder="输入名称..." className="w-full border rounded px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" /></div>
            <div className="p-4 bg白 border-t space-y-2"><button onClick={refreshScreenshot} className="w-full py-2 border border-gray-300 rounded text-sm text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-2"><RefreshCw size={14} /> 重置画面</button><button onClick={handleSave} disabled={!templateName || !selection} className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-sm font-bold shadow-sm flex items-center justify-center gap-2"><Save size={16} /> 保存模板</button></div>
          </div>
        </div>
      </div>
    </div>
  )
}
