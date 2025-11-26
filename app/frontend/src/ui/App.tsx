import React, { useEffect, useMemo, useState, useCallback } from 'react'
import { Monitor, RefreshCcw, Link, Link2Off, MousePointer2, LayoutTemplate, ScrollText, Play, Pause, Plus, Trash2, Target, CheckCircle2, Search, Crosshair, Crop, Pentagon } from 'lucide-react'
import { Tooltip } from './components/Tooltip'
import { ToastContainer } from './components/Toast'
import CapturePage from './components/CapturePage'

const getApi = () => (window as any).pywebview?.api || null

export default function App() {
  const [windows, setWindows] = useState<any[]>([])
  const [selectedWindowId, setSelectedWindowId] = useState('')
  const [boundWindow, setBoundWindow] = useState<any | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [logs, setLogs] = useState<any[]>([])
  const [toasts, setToasts] = useState<any[]>([])
  const [gpuGlobal, setGpuGlobal] = useState(false)
  const [gpuTemplates, setGpuTemplates] = useState(false)
  const [gpuCursor, setGpuCursor] = useState(false)
  const [gpuAuto, setGpuAuto] = useState(false)
  const [alwaysAdmin, setAlwaysAdmin] = useState(false)
  const [bridgeReady, setBridgeReady] = useState(false)

  const [currentTab, setCurrentTab] = useState<'templates'|'calibration'|'logs'|'capture'>('templates')
  const [templates, setTemplates] = useState<any[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const [templateTypeFilter, setTemplateTypeFilter] = useState<'target'|'mouse'>('target')
  const [isCaptureModalOpen, setIsCaptureModalOpen] = useState(false)

  const addLog = useCallback((message: string, type: string = 'info') => {
    const item = { id: Date.now().toString(), timestamp: new Date().toLocaleTimeString(), message, type }
    setLogs(prev => [item, ...prev].slice(0, 200))
  }, [])

  const showToast = useCallback((message: string, type: string = 'info') => {
    const t = { id: Date.now().toString(), message, type }
    setToasts(prev => [...prev, t])
  }, [])

  const notify = useCallback((message: string, type: string) => { showToast(message, type); addLog(message, type as any) }, [showToast, addLog])

  const handleRefreshWindows = async () => {
    addLog('正在刷新窗口列表...', 'info')
    try {
      const a = getApi()
      if (!a) { notify('后端桥未就绪','error'); return }
      try { if (a?.log) await a.log('INFO','refresh windows clicked') } catch {}
      const list = a ? await a.list_windows() : []
      setWindows(list)
      if (!boundWindow && !selectedWindowId && list.length > 0) {
        setSelectedWindowId(list[0].id)
      }
      notify(`窗口列表已刷新（${list.length}）`,'success')
    } catch {
      notify('窗口刷新失败','error')
    }
  }
  const handleBindWindow = () => { const win = windows.find(w => w.id === selectedWindowId); if (win) { setBoundWindow(win); notify(`成功绑定窗口: ${win.name}`, 'success'); try { const a = getApi(); if (a) a.set_config('bound_window_target', win.name) } catch {} } else { notify('请先选择一个需要绑定的窗口','warning') } }
  const handleUnbindWindow = () => { if (boundWindow) { notify(`已解除绑定: ${boundWindow.name}`, 'info'); setBoundWindow(null); try { const a = getApi(); if (a) a.set_config('bound_window_target','') } catch {} ; if (isRunning) { setIsRunning(false); showToast('窗口解绑，脚本自动停止','warning') } } }

  const refreshTemplates = async () => { try { const a = getApi(); if (!a) return []; const t1 = await a.get_templates('confirm'); const t2 = await a.get_templates('cursor'); const map = (row: any) => ({ id: String(row.id), name: row.name, imageUrl: row.file_path, type: row.category === 'cursor' ? 'mouse' : 'target', selectionType: 'rect', createdAt: Date.now(), isCalibrated: false }) ; return [...t1.map(map), ...t2.map(map)] } catch { return [] } }

  const handleDeleteTemplate = async (id: string) => { try { const a = getApi(); if (a) await a.delete_template(parseInt(id)); const refreshed = await refreshTemplates(); setTemplates(refreshed); if (selectedTemplateId===id) setSelectedTemplateId(null); notify('模板已删除','info') } catch { notify('删除模板失败','error') } }

  const handleSaveNewTemplate = (name: string, data: any, imageUrl: string) => { (async () => { try { if (!boundWindow) { notify('请先绑定窗口','warning'); return } const cat = templateTypeFilter === 'mouse' ? 'cursor' : 'confirm'; const a = getApi(); if (a) await a.save_template(name, cat, imageUrl, data.rect, data.points || null, 0.85); const refreshed = await refreshTemplates(); setTemplates(refreshed); notify(`新模板 "${name}" 创建成功`, 'success'); setIsCaptureModalOpen(false) } catch { notify('保存模板失败','error') } })() }

  useEffect(() => { const handler = async (e: KeyboardEvent) => { if (e.key === 'F5' || e.code === 'F5') { e.preventDefault(); showToast('F5 快捷键已触发','info'); const a = getApi(); if (!boundWindow) { notify('启动失败：请先绑定窗口','error'); try { if (a?.log) await a.log('ERROR','run_toggle_start_no_bound') } catch {} ; // 允许后台切换（基于持久化的 bound_window_target）
        try { if (a?.toggle_scheduler_for_bound) await a.toggle_scheduler_for_bound() } catch {} ; return } ; try { if (a?.log) await a.log('INFO','run_toggle_start') } catch {} ; setIsRunning(prev => { const ns = !prev; if (ns) { if (a) a.start_scheduler(boundWindow!.name); notify('自动化脚本已启动','success'); try { if (a?.log) a.log('INFO','run_toggle_mid_running') } catch {} } else { if (a) a.stop_scheduler(); notify('自动化脚本已停止','warning'); try { if (a?.log) a.log('INFO','run_toggle_mid_stopped') } catch {} } return ns }); try { if (a?.log) await a.log('INFO','run_toggle_end') } catch {} } } ; window.addEventListener('keydown', handler); window.addEventListener('keydown', handler, true as any); document.addEventListener('keydown', handler, true as any); return () => { window.removeEventListener('keydown', handler); window.removeEventListener('keydown', handler, true as any); document.removeEventListener('keydown', handler, true as any) } }, [boundWindow, notify, showToast])

  useEffect(() => { (async () => { try { const a = getApi(); if (a) { const gg = await a.get_config('use_gpu_global','0'); const gt = await a.get_config('use_gpu_templates','0'); const gc = await a.get_config('use_gpu_cursor','0'); const ga = await a.get_config('use_gpu_auto','0'); const aa = await a.get_config('always_admin','0'); setGpuGlobal(gg==='1'); setGpuTemplates(gt==='1'); setGpuCursor(gc==='1'); setGpuAuto(ga==='1'); setAlwaysAdmin(aa==='1') } } catch {} })() }, [])

  useEffect(() => { if (bridgeReady) handleRefreshWindows() }, [bridgeReady])

  useEffect(() => {
    const onReady = async () => {
      const a = getApi()
      if (!a) return
      try { if (a?.ping) await a.ping(); if (a?.log) await a.log('INFO','frontend ready') } catch {}
      try { const bound = await a.get_config('bound_window_target',''); if (bound && typeof bound==='string' && bound.length>0) { setBoundWindow({ id: bound, name: bound, hwnd: bound }); addLog(`已恢复绑定窗口: ${bound}`,'info') } } catch {}
      setBridgeReady(true)
    }
    window.addEventListener('pywebviewready', onReady)
    const t = setTimeout(onReady, 600)
    return () => { window.removeEventListener('pywebviewready', onReady); clearTimeout(t) }
  }, [])

  useEffect(() => {
    const onKeyGlobalCapture = async (e: KeyboardEvent) => { if (e.key === 'F9' || e.code === 'F9') { e.preventDefault(); showToast('F9 后台捕获已触发','info'); try { const a = getApi(); if (a?.log) await a.log('INFO','global_F9_start'); if (a?.capture_bound_window_background) { const res = await a.capture_bound_window_background(); const ok = typeof res==='object' ? !!res.ok : !!res; showToast(ok ? '后台已捕获绑定窗口画面' : '后台捕获失败','success'); try { if (a?.log) await a.log(ok ? 'INFO' : 'ERROR', ok ? 'global_F9_mid_ok' : 'global_F9_mid_fail') } catch {} } ; try { if (a?.log) await a.log('INFO','global_F9_end') } catch {} } catch {} } }
    window.addEventListener('keydown', onKeyGlobalCapture); window.addEventListener('keydown', onKeyGlobalCapture, true as any); document.addEventListener('keydown', onKeyGlobalCapture, true as any)
    return () => { window.removeEventListener('keydown', onKeyGlobalCapture); window.removeEventListener('keydown', onKeyGlobalCapture, true as any); document.removeEventListener('keydown', onKeyGlobalCapture, true as any) }
  }, [showToast])

  useEffect(() => {
    let timer: any
    const pollActive = async () => {
      try { const a = getApi(); if (!a) return; const aw = await a.get_active_window(); if (aw) {
        setWindows(prev => {
          const exists = prev.find(w => (w.hwnd && w.hwnd===aw.hwnd) || (w.id && w.id===aw.id))
          const mapped = prev.map(w => ({...w, active: (w.hwnd && w.hwnd===aw.hwnd) || (w.id && w.id===aw.id)}))
          if (exists) return mapped
          return [{...aw, active: true}, ...mapped].slice(0, 50)
        })
      } } catch {}
    }
    timer = setInterval(pollActive, 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let timer: any
    const saveSize = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      const a = getApi(); if (a) { a.set_config('window_width', String(w)); a.set_config('window_height', String(h)) }
    }
    const onResize = () => { clearTimeout(timer); timer = setTimeout(saveSize, 300) }
    window.addEventListener('resize', onResize)
    window.addEventListener('beforeunload', saveSize)
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('beforeunload', saveSize) }
  }, [])

  const toggleCfg = async (key: string, v: boolean) => { try { const a = getApi(); if (a) await a.set_config(key, v ? '1' : '0'); if (isRunning && boundWindow && a) { await a.stop_scheduler(); await a.start_scheduler(boundWindow.name) } } catch {} }
  const handleToggleGpuGlobal = async () => {
    const nv = !gpuGlobal
    const a = getApi()
    setGpuGlobal(nv)
    if (nv) {
      setGpuTemplates(false)
      setGpuCursor(false)
      try {
        if (a?.set_configs) await a.set_configs({ use_gpu_global: '1', use_gpu_templates: '0', use_gpu_cursor: '0' })
        else { if (a) { await a.set_config('use_gpu_global','1'); await a.set_config('use_gpu_templates','0'); await a.set_config('use_gpu_cursor','0') } }
        if (isRunning && boundWindow && a) { await a.stop_scheduler(); await a.start_scheduler(boundWindow.name) }
      } catch {}
    } else {
      await toggleCfg('use_gpu_global', false)
    }
  }
  const handleToggleGpuTemplates = async () => { if (gpuGlobal) { showToast('GPU全局开启时不可选择','warning'); return } const nv=!gpuTemplates; setGpuTemplates(nv); await toggleCfg('use_gpu_templates', nv) }
  const handleToggleGpuCursor = async () => { if (gpuGlobal) { showToast('GPU全局开启时不可选择','warning'); return } const nv=!gpuCursor; setGpuCursor(nv); await toggleCfg('use_gpu_cursor', nv) }
  const handleToggleGpuAuto = async () => { const nv=!gpuAuto; setGpuAuto(nv); await toggleCfg('use_gpu_auto', nv) }
  const handleToggleAlwaysAdmin = async () => { const nv=!alwaysAdmin; setAlwaysAdmin(nv); try { const a = getApi(); if (a) await a.set_config('always_admin', nv ? '1':'0') } catch {} }
  const handleRestartAsAdmin = async () => { try { const a = getApi(); if (a?.restart_as_admin) { addLog('正在以管理员模式重启...', 'info'); await a.restart_as_admin() } } catch { showToast('管理员重启失败','error') } }

  useEffect(() => { let timer: any, since = 0; const poll = async () => { try { const a = getApi(); if (a) { const items = await a.get_logs(since, 200); if (items && items.length) { since = items[items.length-1].id; items.forEach((l:any)=> addLog(l.message, (l.type as any)||'info')) } } } catch {} } ; timer = setInterval(poll, 600); return () => clearInterval(timer) }, [addLog])

  useEffect(() => {
    const onError = (e: ErrorEvent) => { try { const a = getApi(); if (a) a.log('ERROR', `frontend error: ${e.message}`) } catch {} }
    const onRej = (e: PromiseRejectionEvent) => { try { const a = getApi(); if (a) a.log('ERROR', `unhandled rejection: ${e.reason}`) } catch {} }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRej as any)
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRej as any) }
  }, [])

  const filtered = useMemo(()=> templates.filter(t=> t.type===templateTypeFilter), [templates, templateTypeFilter])
  const selectedTemplate = useMemo(()=> templates.find(t=> t.id===selectedTemplateId), [templates, selectedTemplateId])

  const handleOpenCapture = async () => { if (!boundWindow) { notify('无法捕获：请先绑定一个游戏窗口','error'); return } setIsCaptureModalOpen(true); try { const refreshed = await refreshTemplates(); setTemplates(refreshed) } catch {} }

  const handleCalibrateClick = (e: React.MouseEvent<HTMLDivElement>, template: any) => { const rect = e.currentTarget.getBoundingClientRect(); const x = e.clientX - rect.left; const y = e.clientY - rect.top; setTemplates(prev => prev.map(t => t.id===template.id ? { ...t, isCalibrated: true, calibrationPoint: { x, y } } : t)); notify(`校准成功：坐标 [${Math.round(x)}, ${Math.round(y)}]`, 'success') }

  return (
    <div className="flex flex-col h-screen bg-gray-50 text-gray-800 font-sans selection:bg-blue-100">
      <ToastContainer toasts={toasts} removeToast={(id:string)=> setToasts(prev=> prev.filter(t=> t.id!==id))} />
      <header className="bg-white border-b shadow-sm px-6 py-3 flex items-center justify-between shrink-0 z-10">
        <div className="flex items-center gap-4 flex-1">
          <div className="flex items-center gap-2 text-blue-600 font-bold text-lg mr-4 select-none">
            <Monitor className="w-6 h-6" />
            <span>AutoScript</span>
          </div>
          <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-md border border-gray-200">
            <select className="bg-transparent text-sm font-medium text-gray-700 focus:outline-none px-2 py-1 w-64 cursor-pointer" value={selectedWindowId} onChange={(e)=> setSelectedWindowId(e.target.value)} disabled={!!boundWindow}>
              <option value="">-- 选择目标进程 --</option>
              {windows.map((w:any)=> (<option key={w.id} value={w.id}>{w.name}{w.hwnd?` (HWND: ${w.hwnd})`:''}{w.active?' (当前)':''}</option>))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip content="刷新当前运行的窗口列表"><button onClick={handleRefreshWindows} className="p-2 text-gray-500 hover:bg-gray-100 rounded-md transition-colors"><RefreshCcw size={18} /></button></Tooltip>
            {!boundWindow ? (
              <Tooltip content="锁定选中的窗口以进行操作"><button onClick={handleBindWindow} className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-md shadow-sm transition-colors"><Link size={16} /> 绑定窗口</button></Tooltip>
            ) : (
              <Tooltip content="解除当前窗口的锁定状态"><button onClick={handleUnbindWindow} className="flex items-center gap-2 px-4 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-sm font-medium rounded-md transition-colors"><Link2Off size={16} /> 解绑: {boundWindow.name}</button></Tooltip>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Tooltip content="按 F5 快捷键切换运行状态" position="left"><div className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-help ${isRunning ? 'bg-green-100 text-green-700 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>{isRunning ? (<><Play size={12} fill="currentColor" /> 运行中 (F5)</>) : (<><Pause size={12} fill="currentColor" /> 已停止 (F5)</>)}</div></Tooltip>
          <div className="flex items-center gap-2 bg-gray-100 px-2 py-1 rounded-md border">
            <button onClick={handleToggleGpuGlobal} className={`px-2 py-1 text-xs rounded ${gpuGlobal ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 border'}`}>GPU全局</button>
            <button disabled={gpuGlobal} onClick={handleToggleGpuTemplates} className={`px-2 py-1 text-xs rounded ${gpuTemplates ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 border'} ${gpuGlobal ? 'opacity-60 cursor-not-allowed' : ''}`}>GPU模板</button>
            <button disabled={gpuGlobal} onClick={handleToggleGpuCursor} className={`px-2 py-1 text-xs rounded ${gpuCursor ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 border'} ${gpuGlobal ? 'opacity-60 cursor-not-allowed' : ''}`}>GPU鼠标</button>
            <button onClick={handleToggleGpuAuto} className={`px-2 py-1 text-xs rounded ${gpuAuto ? 'bg-emerald-600 text-white' : 'bg-white text-gray-700 border'}`}>GPU自动</button>
            <button onClick={handleRestartAsAdmin} className="px-2 py-1 text-xs rounded bg-amber-600 text-white">管理员重启</button>
            <button onClick={handleToggleAlwaysAdmin} className={`px-2 py-1 text-xs rounded ${alwaysAdmin ? 'bg-amber-600 text-white' : 'bg-white text-gray-700 border'}`}>默认管理员</button>
          </div>
        </div>
      </header>
      <main className="flex-1 flex overflow-hidden">
        <nav className="w-20 bg-white border-r flex flex-col items-center py-6 gap-6 shrink-0 z-0">
          <Tooltip content="管理图片识别模板" position="right"><button onClick={()=> setCurrentTab('templates')} className={`p-3 rounded-xl transition-all ${currentTab==='templates' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}><LayoutTemplate size={24} /></button></Tooltip>
          <Tooltip content="校准鼠标模拟点击坐标" position="right"><button onClick={()=> setCurrentTab('calibration')} className={`p-3 rounded-xl transition-all ${currentTab==='calibration' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}><MousePointer2 size={24} /></button></Tooltip>
          <Tooltip content="查看系统运行日志" position="right"><button onClick={()=> setCurrentTab('logs')} className={`p-3 rounded-xl transition-all ${currentTab==='logs' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}><ScrollText size={24} /></button></Tooltip>
        </nav>
        <div className="flex-1 bg-gray-50 p-6 overflow-hidden flex">
          {currentTab==='templates' && (
            <div className="flex-1 bg-white rounded-lg border shadow-sm flex overflow-hidden animate-in fade-in zoom-in-95 duration-200">
              <div className="w-80 border-r flex flex-col bg-gray-50/50">
                <div className="p-4 border-b bg-white">
                  <h2 className="font-semibold text-gray-800 mb-4">模板管理器</h2>
                  <div className="flex gap-2 mb-2">
                    <button onClick={()=> setTemplateTypeFilter('target')} className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-all ${templateTypeFilter==='target' ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>目标图片</button>
                    <button onClick={()=> setTemplateTypeFilter('mouse')} className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-all ${templateTypeFilter==='mouse' ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>鼠标图标</button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-2">
                  {filtered.length===0 && (<div className="text-center text-gray-400 text-sm mt-10">未找到相关模板</div>)}
                  {filtered.map(t=> (
                    <div key={t.id} onClick={()=> setSelectedTemplateId(t.id)} className={`group flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${selectedTemplateId===t.id ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-100' : 'bg-white border-gray-200 hover:border-blue-200 hover:shadow-sm'}`}>
                      <div className="flex items-center gap-3 overflow-hidden">
                        <div className="w-10 h-10 bg-gray-200 rounded overflow-hidden shrink-0 border relative">
                          <img src={t.imageUrl} alt="" className="w-full h-full object-cover" />
                          {t.selectionType==='poly' && (<div className="absolute top-0 right-0 bg-blue-500 text-white p-0.5 rounded-bl shadow-sm"><Pentagon size={8} /></div>)}
                        </div>
                        <div className="truncate">
                          <div className="text-sm font-medium text-gray-800 truncate">{t.name}</div>
                          <div className="text-xs text-gray-500 flex items-center gap-1">{new Date(t.createdAt).toLocaleTimeString()}</div>
                        </div>
                      </div>
                      <Tooltip content="删除此模板" position="left"><button onClick={(e)=> { e.stopPropagation(); handleDeleteTemplate(t.id) }} className="text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 hover:bg-red-50 rounded"><Trash2 size={16} /></button></Tooltip>
                    </div>
                  ))}
                </div>
                <div className="p-4 border-t bg-white"><Tooltip content="从绑定窗口截取新模板"><button onClick={()=> setCurrentTab('capture')} className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium flex items-center justify-center gap-2 shadow-sm transition-all"><Plus size={16} /> 创建新模板</button></Tooltip></div>
              </div>
              <div className="flex-1 flex flex-col bg-white">
                {selectedTemplate ? (
                  <div className="flex-1 p-8 flex flex-col items-center justify-center animate-in fade-in duration-300">
                    <div className="mb-6 relative group shadow-lg rounded-lg overflow-hidden border bg-gray-100">
                      <img src={selectedTemplate.imageUrl} alt="Preview" className="max-w-md max-h-[50vh] object-contain" />
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white font-medium backdrop-blur-sm">预览大图</div>
                      {selectedTemplate.selectionType==='poly' && (<div className="absolute top-2 right-2 bg-blue-600 text-white px-2 py-1 rounded text-xs font-medium flex items-center gap-1"><Pentagon size={12} /> 多边形</div>)}
                    </div>
                    <div className="text-center">
                      <h3 className="text-xl font-bold text-gray-800">{selectedTemplate.name}</h3>
                      <p className="text-gray-500 text-sm mt-1 font-mono">ID: {selectedTemplate.id}</p>
                      <p className="text-gray-500 text-sm mt-1">类型: {selectedTemplate.type==='mouse' ? '鼠标光标' : '目标识别'}</p>
                      <p className="text-gray-400 text-xs mt-0.5">区域: {selectedTemplate.selectionType==='rect' ? '矩形' : `多边形 (${selectedTemplate.selectionPoints?.length||0} 点)`}</p>
                      {selectedTemplate.type==='mouse' && (<div className={`mt-4 inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${selectedTemplate.isCalibrated ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{selectedTemplate.isCalibrated ? <CheckCircle2 size={14} /> : <Target size={14} />}{selectedTemplate.isCalibrated ? '已校准' : '未校准'}</div>)}
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-gray-300"><Search size={64} className="mb-4 text-gray-200" /><p className="text-lg font-medium">选择一个模板以查看详情</p></div>
                )}
              </div>
            </div>
          )}
          {currentTab==='calibration' && (
            <div className="flex-1 bg-white rounded-lg border shadow-sm flex overflow-hidden animate-in fade-in zoom-in-95 duration-200">
              <div className="w-80 border-r flex flex-col bg-gray-50/50">
                <div className="p-4 border-b bg-white"><h2 className="font-semibold text-gray-800 mb-1">鼠标校准</h2><p className="text-xs text-gray-500">选择一个鼠标模板以定义点击热点。</p></div>
                <div className="flex-1 overflow-y-auto p-2 space-y-2">
                  {templates.filter(t=> t.type==='mouse').length===0 && (<div className="text-center text-gray-400 text-sm mt-10">无鼠标模板。<br/>请在模板管理器中添加。</div>)}
                  {templates.filter(t=> t.type==='mouse').map(t=> (
                    <div key={t.id} onClick={()=> setSelectedTemplateId(t.id)} className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${selectedTemplateId===t.id ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-100' : 'bg-white border-gray-200 hover:border-blue-200'}`}>
                      <div className="flex items-center gap-3"><div className="w-10 h-10 bg-gray-200 rounded overflow-hidden shrink-0 border relative"><img src={t.imageUrl} alt="" className="w-full h-full object-cover" /></div><div><div className="text-sm font-medium text-gray-800">{t.name}</div><div className="text-xs text-gray-500">{t.isCalibrated ? (<span className="text-green-600 flex items-center gap-1"><CheckCircle2 size={10} /> 已校准</span>) : (<span className="text-amber-600 flex items-center gap-1"><Target size={10} /> 待定</span>)}</div></div></div>
                      {t.isCalibrated && <CheckCircle2 className="text-green-500" size={18} />}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex-1 flex flex-col bg-white relative">
                {selectedTemplate && selectedTemplate.type==='mouse' ? (
                  <div className="flex-1 flex flex-col animate-in fade-in duration-300">
                    <div className="p-4 border-b flex justify-between items-center bg-gray-50"><h3 className="font-medium text-gray-800">校准工作台</h3><div className="text-xs text-gray-500 flex items-center gap-2"><Crosshair size={14} /> 点击图片以设置鼠标精确落点</div></div>
                    <div className="flex-1 flex items-center justify-center bg-gray-100 overflow-auto p-8 relative"><div className="absolute top-4 right-4 bg-white/90 backdrop-blur p-2 rounded border text-xs text-gray-500 pointer-events-none z-10">移动鼠标查看十字线，点击确认</div><div className="relative shadow-2xl cursor-crosshair border-4 border-white select-none ring-1 ring-black/10" onClick={(e)=> handleCalibrateClick(e, selectedTemplate)}><img src={selectedTemplate.imageUrl} alt="Calibration Target" className="max-w-none block" />{selectedTemplate.calibrationPoint && (<div className="absolute w-6 h-6 border-2 border-red-500 rounded-full -ml-3 -mt-3 flex items-center justify-center pointer-events-none animate-ping-once" style={{ left: selectedTemplate.calibrationPoint.x, top: selectedTemplate.calibrationPoint.y }}><div className="w-0.5 h-3 bg-red-500 absolute" /><div className="h-0.5 w-3 bg-red-500 absolute" /></div>)}</div></div>
                    <div className="p-4 border-t bg-white"><div className="flex gap-8 text-sm text-gray-600"><div><span className="font-bold block text-gray-900 text-xs uppercase tracking-wider mb-1">落点坐标</span><span className="font-mono bg-gray-100 px-2 py-1 rounded">{selectedTemplate.calibrationPoint ? `${Math.round(selectedTemplate.calibrationPoint.x)}, ${Math.round(selectedTemplate.calibrationPoint.y)}` : '未设置'}</span></div><div><span className="font-bold block text-gray-900 text-xs uppercase tracking-wider mb-1">校准状态</span>{selectedTemplate.isCalibrated ? (<span className="text-green-600 font-medium">Ready (就绪)</span>) : (<span className="text-amber-500 font-medium">Pending (等待输入)</span>)}</div></div></div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-gray-300"><MousePointer2 size={64} className="mb-4 text-gray-200" /><p className="text-lg font-medium">选择一个鼠标模板进行校准</p></div>
                )}
              </div>
            </div>
          )}
          {currentTab==='logs' && (
            <div className="flex-1 bg-white rounded-lg border shadow-sm flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
              <div className="p-4 border-b bg-gray-50 flex justify-between items-center"><h2 className="font-semibold text-gray-800">系统日志</h2><Tooltip content="清除所有历史日志"><button onClick={()=> { setLogs([]); notify('日志已清空','info') }} className="text-xs text-red-600 hover:text-red-800 hover:underline px-2 py-1">清空日志</button></Tooltip></div>
              <div className="flex-1 overflow-y-auto p-4 font-mono text-sm space-y-1">{logs.length===0 && <div className="text-gray-400 italic text-center mt-10">暂无日志记录。</div>}{logs.map(log=> (<div key={log.id} className="flex gap-3 border-b border-gray-50 pb-1 last:border-0 hover:bg-gray-50 px-2 rounded-sm"><span className="text-gray-400 select-none w-20 shrink-0">{log.timestamp}</span><span className={`${log.type==='error' ? 'text-red-600 font-bold' : ''} ${log.type==='warning' ? 'text-amber-600' : ''} ${log.type==='success' ? 'text-emerald-600' : ''} ${log.type==='info' ? 'text-gray-700' : ''}`}>{log.message}</span></div>))}</div>
            </div>
          )}
        </div>
      </main>
      {currentTab==='capture' && (
        <CapturePage onBack={()=> setCurrentTab('templates')} onSave={handleSaveNewTemplate} boundWindowTarget={boundWindow?.hwnd || boundWindow?.name || null} />
      )}
    </div>
  )
}
