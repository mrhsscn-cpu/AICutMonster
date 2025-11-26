import React, { useState, useEffect, useRef, useCallback } from 'react'
import { RefreshCw, Crop, Save, ArrowLeft, Hand, ZoomIn, ZoomOut, Maximize, Pentagon } from 'lucide-react'
import { Tooltip } from './Tooltip'

type SelectionType = 'rect'|'poly'
const getApi = () => (window as any).pywebview?.api || null

export default function CapturePage({ onBack, onSave, boundWindowTarget }: { onBack: ()=> void; onSave: (name: string, data: any, imageBlob: string)=> void; boundWindowTarget: string | null }) {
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
  const [previewUrl, setPreviewUrl] = useState('')
  const previewImgRef = useRef<HTMLImageElement>(null)
  const [previewScale, setPreviewScale] = useState(1)
  const [previewPos, setPreviewPos] = useState({ x: 0, y: 0 })
  const [previewPanning, setPreviewPanning] = useState(false)
  const previewContainerRef = useRef<HTMLDivElement>(null)
  const [previewImgSize, setPreviewImgSize] = useState<{width:number;height:number}>({ width: 0, height: 0 })
  const [captureError, setCaptureError] = useState<string|null>(null)

  const viewportRef = useRef<HTMLDivElement>(null)
  const draftRectRef = useRef<SVGRectElement>(null)
  const draftLabelRef = useRef<SVGTextElement>(null)
  const rafBusyRef = useRef(false)
  const isDraggingRectRef = useRef(false)
  const mousePosRef = useRef<{x:number;y:number}>({ x: 0, y: 0 })
  const startPosRef = useRef<{x:number;y:number}>({ x: 0, y: 0 })
  const polyDraftRef = useRef<SVGPolylineElement>(null)
  const polyRafBusyRef = useRef(false)
  const polyPendingRef = useRef<{x:number;y:number}[]|null>(null)
  const shiftPressedRef = useRef(false)
  const altPressedRef = useRef(false)
  const undoRef = useRef<Array<{x:number;y:number}[]>>([])
  const redoRef = useRef<Array<{x:number;y:number}[]>>([])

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

  const refreshScreenshot = async () => {
    try {
      const a = getApi(); if (!a) return
      try { if (a?.log) await a.log('INFO','capture_refresh_start') } catch {}
      let target = boundWindowTarget
      if (!target && a.get_config) { try { const t = await a.get_config('bound_window_target',''); if (t) target = t } catch {} }
      if (!target) { setCaptureError('未绑定窗口，无法捕获'); return }
      if (a.capture_window_ex) {
        const r = await a.capture_window_ex(target)
        if (r && r.ok && r.data_url) { setScreenshotUrl(r.data_url); setCaptureError(null); try { if (a?.log) await a.log('INFO',`capture_refresh_mid_ok method=${r.method} elapsed=${r.elapsed_ms}`) } catch {} } else { setScreenshotUrl(''); setCaptureError('需要管理员权限运行以捕获此窗口'); try { if (a?.log) await a.log('ERROR','capture_refresh_mid_fail') } catch {} }
      } else {
        const dataUrl = await a.capture_window(target)
        setScreenshotUrl(dataUrl || '')
        setCaptureError(dataUrl ? null : '需要管理员权限运行以捕获此窗口')
        try { if (a?.log) await a.log(dataUrl ? 'INFO' : 'ERROR', dataUrl ? 'capture_refresh_mid_ok_basic' : 'capture_refresh_mid_fail_basic') } catch {}
      }
      setSelection(null); setPolyPoints([]); setIsPolyComplete(false); isDraggingRectRef.current = false; hideDraft()
      try { if (a?.log) await a.log('INFO','capture_refresh_end') } catch {}
    } catch { setCaptureError('窗口捕获失败') }
  }

  useEffect(() => { refreshScreenshot() }, [boundWindowTarget])

  useEffect(() => {
    (async () => { try { if (!screenshotUrl) { const a = getApi(); if (a?.get_config) { const last = await a.get_config('last_capture_data_url',''); if (last) { setScreenshotUrl(last); setCaptureError(null) } } } } catch {} })()
  }, [])

  const toNative = (clientX: number, clientY: number) => {
    const rect = viewportRef.current!.getBoundingClientRect()
    const vx = clientX - rect.left
    const vy = clientY - rect.top
    const x = Math.floor(Math.max(0, Math.min(imgSize.width, (vx - position.x)/scale)))
    const y = Math.floor(Math.max(0, Math.min(imgSize.height, (vy - position.y)/scale)))
    return { x, y }
  }

  const toNativeFloat = (clientX: number, clientY: number) => {
    const rect = viewportRef.current!.getBoundingClientRect()
    const vx = clientX - rect.left
    const vy = clientY - rect.top
    const x = Math.max(0, Math.min(imgSize.width, (vx - position.x)/scale))
    const y = Math.max(0, Math.min(imgSize.height, (vy - position.y)/scale))
    return { x, y }
  }

  const updateDraftRect = (x1:number,y1:number,x2:number,y2:number) => {
    if (rafBusyRef.current) return
    rafBusyRef.current = true
    requestAnimationFrame(() => {
      if (!draftRectRef.current) { rafBusyRef.current = false; return }
      const x = Math.min(x1,x2), y = Math.min(y1,y2)
      const w = Math.abs(x2-x1), h = Math.abs(y2-y1)
      draftRectRef.current.setAttribute('x', String(x))
      draftRectRef.current.setAttribute('y', String(y))
      draftRectRef.current.setAttribute('width', String(w))
      draftRectRef.current.setAttribute('height', String(h))
      draftRectRef.current.style.display = 'block'
      if (draftLabelRef.current) {
        draftLabelRef.current.setAttribute('x', String(x + 4))
        draftLabelRef.current.setAttribute('y', String(y + 14))
        draftLabelRef.current.textContent = `${x},${y}  ${w}×${h}`
        draftLabelRef.current.style.display = w>0 && h>0 ? 'block' : 'none'
      }
      rafBusyRef.current = false
    })
  }

  const hideDraft = () => {
    if (draftRectRef.current) draftRectRef.current.style.display = 'none'
    if (draftLabelRef.current) draftLabelRef.current.style.display = 'none'
    if (polyDraftRef.current) polyDraftRef.current.style.display = 'none'
  }

  const computeRectWithModifiers = (st:{x:number;y:number}, cur:{x:number;y:number}, shift:boolean, alt:boolean) => {
    let x = Math.min(st.x, cur.x)
    let y = Math.min(st.y, cur.y)
    let w = Math.abs(cur.x - st.x)
    let h = Math.abs(cur.y - st.y)
    if (shift) { const s = Math.max(w, h); w = s; h = s }
    if (alt) { x = st.x - w/2; y = st.y - h/2 }
    return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) }
  }

  const updatePolyDraft = (pts: {x:number;y:number}[]) => {
    polyPendingRef.current = pts
    if (polyRafBusyRef.current) return
    polyRafBusyRef.current = true
    requestAnimationFrame(() => {
      const cur = polyPendingRef.current
      polyRafBusyRef.current = false
      if (!cur || !polyDraftRef.current) return
      const s = cur.map(p=> `${p.x},${p.y}`).join(' ')
      polyDraftRef.current.setAttribute('points', s)
      polyDraftRef.current.style.display = cur.length>0 ? 'block' : 'none'
    })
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

  useEffect(() => {
    if (!viewportRef.current) return
    const ro = new ResizeObserver(() => fitImageToScreen())
    ro.observe(viewportRef.current)
    return () => ro.disconnect()
  }, [fitImageToScreen])

  const handleMouseDown = (e: React.MouseEvent) => {
    const isHand = activeTool==='hand' || e.button===1
    if (isHand) { setIsPanning(true); startPosRef.current = { x: e.clientX, y: e.clientY }; e.preventDefault(); return }
    if (e.button!==0) return
    const native = toNative(e.clientX, e.clientY)
    const nativeF = toNativeFloat(e.clientX, e.clientY)
    shiftPressedRef.current = e.shiftKey
    altPressedRef.current = e.altKey
    if (activeTool==='poly') {
      if (isPolyComplete) { setPolyPoints([]); setIsPolyComplete(false); updatePolyDraft([]); undoRef.current = []; redoRef.current = [] }
      const first = polyPoints[0]
      const coincide = first ? (Math.round(nativeF.x) === Math.round(first.x) && Math.round(nativeF.y) === Math.round(first.y)) : false
      if ((e.detail>=2 && polyPoints.length>=2) || (coincide && polyPoints.length>=2)) { setIsPolyComplete(true); hideDraft(); return }
      setSelection(null)
      setIsPolyComplete(false)
      setPolyPoints(prev => { const next = [...prev, nativeF]; undoRef.current.push(prev); redoRef.current = []; return next })
      updatePolyDraft([...polyPoints, nativeF])
    } else {
      isDraggingRectRef.current = true
      startPosRef.current = native
      setSelection(null)
      updateDraftRect(native.x, native.y, native.x, native.y)
    }
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) { const dx = e.clientX - startPosRef.current.x; const dy = e.clientY - startPosRef.current.y; setPosition(prev=> ({ x: prev.x + dx, y: prev.y + dy })); startPosRef.current = { x: e.clientX, y: e.clientY }; return }
    const native = toNative(e.clientX, e.clientY)
    const nativeF = toNativeFloat(e.clientX, e.clientY)
    mousePosRef.current = native
    if (activeTool==='poly') {
      if (isPolyComplete) { hideDraft(); return }
      if (polyPoints.length>0) {
        const tail = polyPoints[polyPoints.length-1]
        const dx = nativeF.x - tail.x
        const dy = nativeF.y - tail.y
        const nxt = e.altKey ? (Math.abs(dx) >= Math.abs(dy) ? { x: nativeF.x, y: tail.y } : { x: tail.x, y: nativeF.y }) : nativeF
        updatePolyDraft([...polyPoints, nxt])
      }
      if (polyPoints.length>0 && draftLabelRef.current) {
        draftLabelRef.current.setAttribute('x', String(Math.round(nativeF.x) + 4))
        draftLabelRef.current.setAttribute('y', String(Math.round(nativeF.y) + 14))
        draftLabelRef.current.textContent = `${Math.round(nativeF.x)},${Math.round(nativeF.y)}`
        draftLabelRef.current.style.display = 'block'
      }
    } else {
      if (isDraggingRectRef.current) {
        const st = startPosRef.current
        const r = computeRectWithModifiers(st, native, e.shiftKey, e.altKey)
        updateDraftRect(r.x, r.y, r.x + r.width, r.y + r.height)
        if (draftLabelRef.current) {
          draftLabelRef.current.setAttribute('x', String(r.x + 4))
          draftLabelRef.current.setAttribute('y', String(r.y + 14))
          draftLabelRef.current.textContent = `${r.x},${r.y}  ${r.width}×${r.height}`
          draftLabelRef.current.style.display = r.width>0 && r.height>0 ? 'block' : 'none'
        }
      } else {
        hideDraft()
      }
    }
  }

  const handleMouseUp = () => {
    if (isPanning) { setIsPanning(false); return }
    if (activeTool==='poly') return
    const cur = mousePosRef.current
    const st = startPosRef.current
    const r = computeRectWithModifiers(st, cur, shiftPressedRef.current, altPressedRef.current)
    if (r.width>0 && r.height>0) setSelection(r)
    isDraggingRectRef.current = false
    hideDraft()
  }

  const handleMouseLeave = () => {
    isDraggingRectRef.current = false
    setIsPanning(false)
    hideDraft()
  }

  const completePoly = () => { if (polyPoints.length>=3) setIsPolyComplete(true) }
  const resetPoly = () => { setPolyPoints([]); setIsPolyComplete(false) }

  const updatePreview = useCallback(() => {
    try {
      const img = new Image()
      img.src = screenshotUrl
      img.onload = () => {
        let rect = selection
        if (!rect && isPolyComplete && polyPoints.length>=3) {
          let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
          polyPoints.forEach(p=> { if(p.x<minX) minX=p.x; if(p.y<minY) minY=p.y; if(p.x>maxX) maxX=p.x; if(p.y>maxY) maxY=p.y })
          rect = { x: minX, y: minY, width: maxX-minX, height: maxY-minY }
        }
        if (!rect || rect.width<=0 || rect.height<=0) { setPreviewUrl(''); return }
        const canvas = document.createElement('canvas')
        canvas.width = rect.width
        canvas.height = rect.height
        const ctx = canvas.getContext('2d')!
        ctx.imageSmoothingEnabled = true
        ;(ctx as any).imageSmoothingQuality = 'high'
        ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
        setPreviewUrl(canvas.toDataURL('image/png'))
        setPreviewImgSize({ width: rect.width, height: rect.height })
      }
    } catch {}
  }, [screenshotUrl, selection, isPolyComplete, polyPoints])

  useEffect(() => { updatePreview() }, [updatePreview])

  useEffect(() => {
    const onKey = async (e: KeyboardEvent) => { if (e.key === 'F9' || e.code === 'F9') { e.preventDefault(); try { const a = getApi(); if (a?.log) await a.log('INFO','capture_hotkey_F9'); } catch {} ; await refreshScreenshot() } }
    window.addEventListener('keydown', onKey); window.addEventListener('keydown', onKey, true as any); document.addEventListener('keydown', onKey, true as any)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keydown', onKey, true as any); document.removeEventListener('keydown', onKey, true as any) }
  }, [])

  const fitPreviewToContainerWithSize = useCallback((w:number, h:number) => {
    if (!previewContainerRef.current || w===0 || h===0) return
    const rect = previewContainerRef.current.getBoundingClientRect()
    const pad = 8
    const sx = (rect.width - pad)/w
    const sy = (rect.height - pad)/h
    const s = Math.min(sx, sy)
    setPreviewScale(s)
    setPreviewPos({ x: 0, y: 0 })
  }, [])

  useEffect(() => { if (previewImgSize.width>0 && previewImgSize.height>0) fitPreviewToContainerWithSize(previewImgSize.width, previewImgSize.height) }, [previewImgSize, fitPreviewToContainerWithSize])

  useEffect(() => {
    if (!previewContainerRef.current) return
    const ro = new ResizeObserver(() => { if (previewImgSize.width>0 && previewImgSize.height>0) fitPreviewToContainerWithSize(previewImgSize.width, previewImgSize.height) })
    ro.observe(previewContainerRef.current)
    return () => ro.disconnect()
  }, [previewImgSize, fitPreviewToContainerWithSize])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Shift') { shiftPressedRef.current = e.type==='keydown' }
      if (e.key === 'Alt') { altPressedRef.current = e.type==='keydown' }
      if (activeTool==='poly') {
        if ((e.key === 'Delete' || e.key === 'Backspace') && polyPoints.length>0 && !isPolyComplete) {
          e.preventDefault()
          setPolyPoints(prev => { const next = prev.slice(0, -1); undoRef.current.push(prev); redoRef.current = []; updatePolyDraft(next); return next })
        }
        if (e.key === 'Enter' && polyPoints.length>=2 && !isPolyComplete) { e.preventDefault(); setIsPolyComplete(true); hideDraft() }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z' && polyPoints.length>0 && !isPolyComplete) {
          e.preventDefault()
          const last = undoRef.current.pop()
          if (last) { redoRef.current.push(polyPoints); setPolyPoints(last); updatePolyDraft(last) }
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='y' && !isPolyComplete) {
          e.preventDefault()
          const redo = redoRef.current.pop()
          if (redo) { undoRef.current.push(polyPoints); setPolyPoints(redo); updatePolyDraft(redo) }
        }
      }
      if (!selection) return
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault()
        const dx = e.key==='ArrowLeft' ? -1 : e.key==='ArrowRight' ? 1 : 0
        const dy = e.key==='ArrowUp' ? -1 : e.key==='ArrowDown' ? 1 : 0
        setSelection(prev => prev ? { ...prev, x: prev.x + dx, y: prev.y + dy } : prev)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey) }
  }, [selection, activeTool, polyPoints, isPolyComplete])

  const handleSave = () => {
    let data
    const tool = activeTool==='hand' ? lastTool : activeTool
    if (tool==='rect' && selection) data = { rect: selection, type: 'rect' as SelectionType }
    else if (tool==='poly' && polyPoints.length>=3 && isPolyComplete) {
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
      polyPoints.forEach(p=> { if(p.x<minX) minX=p.x; if(p.y<minY) minY=p.y; if(p.x>maxX) maxX=p.x; if(p.y>maxY) maxY=p.y })
      data = { rect: { x: minX, y: minY, width: maxX-minX, height: maxY-minY }, points: polyPoints, type: 'poly' as SelectionType }
    } else return
    onSave(templateName, data, screenshotUrl)
  }

  return (
    <div className="flex flex-col h-full">
      <header className="h-14 border-b flex items-center justify-between px-4 bg-gray-50 shrink-0 z-20 select-none">
        <div className="flex items-center gap-2">
          <button onClick={onBack} className="px-3 py-1.5 rounded bg-white border hover:bg-gray-50 text-gray-700 flex items-center gap-2"><ArrowLeft size={16} /> 返回</button>
          <span className="font-semibold text-gray-700 flex items-center gap-2"><Crop size={18} /> 捕获工作台</span>
          <span className="text-xs text-gray-400 font-mono ml-2">{imgSize.width} x {imgSize.height} px</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex bg-white border rounded-md shadow-sm p-1 gap-1">
            <Tooltip content="矩形选框"><button onClick={()=> { hideDraft(); isDraggingRectRef.current=false; setActiveTool('rect'); setLastTool('rect') }} className={`p-1.5 rounded ${activeTool==='rect' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}><Crop size={18} /></button></Tooltip>
            <Tooltip content="多边形套索"><button onClick={()=> { hideDraft(); isDraggingRectRef.current=false; setActiveTool('poly'); setLastTool('poly') }} className={`p-1.5 rounded ${activeTool==='poly' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}><Pentagon size={18} /></button></Tooltip>
            <div className="w-px bg-gray-200 mx-1"></div>
            <Tooltip content="抓手工具"><button onClick={()=> { hideDraft(); isDraggingRectRef.current=false; setActiveTool('hand') }} className={`p-1.5 rounded ${activeTool==='hand' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}><Hand size={18} /></button></Tooltip>
          </div>
          <div className="flex items-center gap-2 bg-gray-100 rounded-lg p-1">
            <button onClick={()=> setScale(s=> Math.max(0.1, s*0.8))} className="p-1 hover:bg-white rounded"><ZoomOut size={16} /></button>
            <span className="text-xs font-mono w-12 text-center">{Math.round(scale*100)}%</span>
            <input type="range" min={10} max={3200} value={Math.round(scale*1000)} onChange={(e)=> { const v = Number(e.target.value)/1000; setScale(Math.min(32, Math.max(0.1, v))) }} className="w-32" />
            <button onClick={()=> setScale(s=> Math.min(32, s*1.25))} className="p-1 hover:bg-white rounded"><ZoomIn size={16} /></button>
            <Tooltip content="适应屏幕"><button onClick={fitImageToScreen} className="p-1 hover:bg-white rounded text-blue-600"><Maximize size={16} /></button></Tooltip>
          </div>
        </div>
      </header>
      <div className="flex-1 overflow-hidden flex">
        <div ref={viewportRef} className="flex-1 bg-[#1e1e1e] relative overflow-hidden cursor-crosshair" onWheel={handleWheel} onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onMouseLeave={handleMouseLeave}>
          <div style={{ width: imgSize.width, height: imgSize.height, transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`, transformOrigin: '0 0', imageRendering: scale>1?'pixelated':'auto' }} className="absolute shadow-2xl">
            <img src={screenshotUrl} alt="Canvas" className="w-full h-full block select-none" onLoad={(e)=> { const img=e.currentTarget; setImgSize({ width: img.naturalWidth, height: img.naturalHeight }); fitImageToScreen() }} />
            <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-visible" viewBox={`0 0 ${imgSize.width} ${imgSize.height}`}>
              {selection && (
                <>
                  <rect x={selection.x} y={selection.y} width={selection.width} height={selection.height} fill="rgba(59,130,246,0.15)" stroke="#3b82f6" strokeDasharray="6 4" className="ants" strokeWidth={1.5/scale} vectorEffect="non-scaling-stroke" />
                </>
              )}
              {isPolyComplete && polyPoints.length>0 && (
                <polygon points={polyPoints.map(p=> `${p.x},${p.y}`).join(' ')} shapeRendering="geometricPrecision" fill={'rgba(59,130,246,0.15)'} stroke="#3b82f6" strokeWidth={1.5/scale} vectorEffect="non-scaling-stroke" />
              )}
              {polyPoints.length>0 && (
                <>
                  {polyPoints.map((p, i)=> (
                    <circle key={i} cx={p.x} cy={p.y} r={2/scale} fill="#fff" stroke="#3b82f6" strokeWidth={1/scale} vectorEffect="non-scaling-stroke" />
                  ))}
                </>
              )}
              <polyline ref={polyDraftRef} display="none" shapeRendering="geometricPrecision" fill={'none'} stroke="#3b82f6" strokeWidth={1.5/scale} vectorEffect="non-scaling-stroke" />
              <rect ref={draftRectRef} display="none" fill="rgba(59,130,246,0.2)" stroke="#3b82f6" vectorEffect="non-scaling-stroke" strokeWidth={1.5/scale} />
              <text ref={draftLabelRef} display="none" fill="#3b82f6" fontSize={12/scale} />
            </svg>
            {captureError && (<div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-sm">{captureError}</div>)}
          </div>
          {((!screenshotUrl) || captureError) && (
            <div className="absolute inset-0 flex items-center justify-center z-10">
              <div className="px-3 py-2 rounded bg-black/50 text-white text-sm">{captureError || '暂无画面，请按 F9 捕获'}</div>
            </div>
          )}
        </div>
        <div className="w-72 bg-gray-50 border-l flex flex-col shadow-xl z-20 overflow-hidden">
          <div className="p-4 border-b bg-white"><h3 className="font-bold text-gray-800 text-sm mb-1">选区预览</h3><div ref={previewContainerRef} className="w-full h-40 bg-gray-200 rounded border border-gray-300 relative overflow-hidden" onWheel={(e)=> { e.preventDefault(); const z = Math.exp(-Math.sign(e.deltaY)*0.1); const ns = Math.min(16, Math.max(0.25, previewScale*z)); const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect(); const mx = e.clientX - rect.left; const my = e.clientY - rect.top; const nx = mx - (mx - previewPos.x)*(ns/previewScale); const ny = my - (my - previewPos.y)*(ns/previewScale); setPreviewScale(ns); setPreviewPos({ x: nx, y: ny }) }} onMouseDown={(e)=> { setPreviewPanning(true); (startPosRef as any).current = { x: e.clientX, y: e.clientY } }} onMouseMove={(e)=> { if (!previewPanning) return; const dx = e.clientX - (startPosRef as any).current.x; const dy = e.clientY - (startPosRef as any).current.y; setPreviewPos(prev=> ({ x: prev.x + dx, y: prev.y + dy })); (startPosRef as any).current = { x: e.clientX, y: e.clientY } }} onMouseUp={()=> setPreviewPanning(false)} onMouseLeave={()=> setPreviewPanning(false)}>{previewUrl ? (<img ref={previewImgRef} src={previewUrl} alt="Preview" style={{ transform: `translate(-50%, -50%) translate(${previewPos.x}px, ${previewPos.y}px) scale(${previewScale})`, transformOrigin: '50% 50%', imageRendering: previewScale>1?'pixelated':'auto', willChange: 'transform' }} className="absolute top-1/2 left-1/2" />) : (<span className="absolute inset-0 flex items-center justify-center text-xs text-gray-500">无选区</span>)}<div className="absolute bottom-1 right-1 bg-black/50 text-white text-xs px-2 py-0.5 rounded">{Math.round(previewScale*100)}%</div></div></div>
          <div className="p-3"><label className="block text-xs font-bold text-gray-700 mb-1">模板名称</label><input type="text" value={templateName} onChange={(e)=> setTemplateName(e.target.value)} placeholder="输入名称..." className="w-full border rounded px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none" /></div>
          <div className="p-4 bg-white border-t space-y-2">
            <Tooltip content="按 F9 快捷键捕获绑定窗口画面">
              <button onClick={async ()=> { try { const a = getApi(); if (a?.log) await a.log('INFO','capture_btn_clicked_start') } catch {} ; await refreshScreenshot(); try { const a = getApi(); if (a?.log) await a.log('INFO','capture_btn_clicked_end') } catch {} }} className="w-full py-2 border border-gray-300 rounded text-sm text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-2">
                <RefreshCw size={14} /> 捕获画面 <span className="ml-1 text-xs text-gray-400">(F9)</span>
              </button>
            </Tooltip>
            <div className="flex gap-2">
              <button onClick={handleSave} disabled={!templateName || !(selection || (isPolyComplete && polyPoints.length>=3))} className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-sm font-bold shadow-sm flex items-center justify-center gap-2"><Save size={16} /> 保存模板</button>
              {activeTool==='poly' && (<><button onClick={resetPoly} className="px-2 py-2 border rounded text-sm">重置</button></>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
