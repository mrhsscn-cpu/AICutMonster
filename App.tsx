import React, { useState, useEffect, useCallback } from 'react';
import { 
  Monitor, 
  RefreshCcw, 
  Link, 
  Link2Off, 
  MousePointer2, 
  LayoutTemplate, 
  ScrollText, 
  Play, 
  Pause, 
  Plus, 
  Trash2, 
  Target, 
  CheckCircle2, 
  Search,
  Crosshair,
  Crop,
  Pentagon
} from 'lucide-react';

import CaptureModal from './components/CaptureModal';
import { ToastContainer } from './components/Toast';
import { Tooltip } from './components/Tooltip';
import { WindowProcess, Template, LogEntry, TabView, TemplateType, ToastMessage, ToastType, SelectionType } from './types';

const api: any = (window as any).pywebview?.api || null;

const App: React.FC = () => {
  // --- Global State ---
  const [windows, setWindows] = useState<WindowProcess[]>([]);
  const [selectedWindowId, setSelectedWindowId] = useState<string>('');
  const [boundWindow, setBoundWindow] = useState<WindowProcess | null>(null);
  const [isScriptRunning, setIsScriptRunning] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [gpuGlobal, setGpuGlobal] = useState<boolean>(false);
  const [gpuTemplates, setGpuTemplates] = useState<boolean>(false);
  const [gpuCursor, setGpuCursor] = useState<boolean>(false);
  const [gpuAuto, setGpuAuto] = useState<boolean>(false);
  
  // --- Tab State ---
  const [currentTab, setCurrentTab] = useState<TabView>('templates');
  
  // --- Template State ---
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [templateTypeFilter, setTemplateTypeFilter] = useState<TemplateType>('target');
  
  // --- Modal State ---
  const [isCaptureModalOpen, setIsCaptureModalOpen] = useState(false);

  // --- Helpers ---
  const addLog = useCallback((message: string, type: LogEntry['type'] = 'info') => {
    const newLog: LogEntry = {
      id: Date.now().toString() + Math.random(),
      timestamp: new Date().toLocaleTimeString(),
      message,
      type
    };
    setLogs(prev => [newLog, ...prev].slice(0, 100)); // Keep last 100
  }, []);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const newToast: ToastMessage = {
      id: Date.now().toString() + Math.random(),
      message,
      type
    };
    setToasts(prev => [...prev, newToast]);
  }, []);

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Helper to do both Log and Toast
  const notify = useCallback((message: string, type: ToastType) => {
    showToast(message, type);
    addLog(message, type as LogEntry['type']);
  }, [addLog, showToast]);

  // --- Handlers: Window Binding ---
  const handleRefreshWindows = async () => {
    addLog('正在刷新窗口列表...', 'info');
    try {
      const list = api ? await api.list_windows() : [];
      setWindows(list);
      notify('窗口列表已刷新', 'success');
    } catch (e) {
      notify('窗口刷新失败', 'error');
    }
  };

  const handleBindWindow = () => {
    const win = windows.find(w => w.id === selectedWindowId);
    if (win) {
      setBoundWindow(win);
      notify(`成功绑定窗口: ${win.name}`, 'success');
    } else {
      notify('请先选择一个需要绑定的窗口', 'warning');
    }
  };

  const handleUnbindWindow = () => {
    if (boundWindow) {
      notify(`已解除绑定: ${boundWindow.name}`, 'info');
      setBoundWindow(null);
      if (isScriptRunning) {
        setIsScriptRunning(false);
        showToast('窗口解绑，脚本自动停止', 'warning');
      }
    }
  };

  // --- Handlers: Templates ---
  const handleDeleteTemplate = async (id: string) => {
    try {
      if (api) await api.delete_template(parseInt(id));
      const refreshed = await refreshTemplates();
      setTemplates(refreshed);
      if (selectedTemplateId === id) setSelectedTemplateId(null);
      notify('模板已删除', 'info');
    } catch {
      notify('删除模板失败', 'error');
    }
  };

  const handleSaveNewTemplate = (
      name: string, 
      data: { rect: {x:number, y:number, width:number, height:number}, points?: {x:number, y:number}[], type: SelectionType }, 
      imageUrl: string
  ) => {
    (async () => {
      try {
        if (!boundWindow) { notify('请先绑定窗口', 'warning'); return; }
        const cat = templateTypeFilter === 'mouse' ? 'cursor' : 'confirm';
        if (api) await api.save_template(name, cat, imageUrl, data.rect, data.points || null, 0.85);
        const refreshed = await refreshTemplates();
        setTemplates(refreshed);
        notify(`新模板 "${name}" 创建成功`, 'success');
        setIsCaptureModalOpen(false);
      } catch {
        notify('保存模板失败', 'error');
      }
    })();
  };

  const handleOpenCapture = async () => {
    if (!boundWindow) {
        notify('无法捕获：请先绑定一个游戏窗口', 'error');
        return;
    }
    setIsCaptureModalOpen(true);
    try {
      const refreshed = await refreshTemplates();
      setTemplates(refreshed);
    } catch {}
  };

  // --- Handlers: Calibration ---
  const handleCalibrateClick = (e: React.MouseEvent<HTMLDivElement>, template: Template) => {
     const rect = e.currentTarget.getBoundingClientRect();
     const x = e.clientX - rect.left;
     const y = e.clientY - rect.top;

     const updatedTemplates = templates.map(t => {
        if(t.id === template.id) {
            return {
                ...t,
                isCalibrated: true,
                calibrationPoint: { x, y }
            };
        }
        return t;
     });
     setTemplates(updatedTemplates);
     notify(`校准成功：坐标 [${Math.round(x)}, ${Math.round(y)}]`, 'success');
  };

  // --- Global Hotkeys (F5) ---
  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if (e.key === 'F5') {
        e.preventDefault(); 
        
        if (!boundWindow) {
             notify('启动失败：请先绑定窗口', 'error');
             return;
        }

        setIsScriptRunning(prev => {
            const newState = !prev;
            if (newState) {
                if (api) api.start_scheduler(boundWindow!.name, false);
                notify('自动化脚本已启动', 'success');
            } else {
                if (api) api.stop_scheduler();
                notify('自动化脚本已停止', 'warning');
            }
            return newState;
        });
      }
    };

    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, [boundWindow, notify]);

  useEffect(() => {
    (async () => {
      try {
        if (api) {
          const gg = await api.get_config('use_gpu_global', '0');
          const gt = await api.get_config('use_gpu_templates', '0');
          const gc = await api.get_config('use_gpu_cursor', '0');
          const ga = await api.get_config('use_gpu_auto', '0');
          setGpuGlobal(gg === '1');
          setGpuTemplates(gt === '1');
          setGpuCursor(gc === '1');
          setGpuAuto(ga === '1');
        }
      } catch {}
    })();
  }, []);

  const handleToggleGpuGlobal = async () => {
    try {
      const nv = !gpuGlobal;
      setGpuGlobal(nv);
      if (api) await api.set_config('use_gpu_global', nv ? '1' : '0');
      if (isScriptRunning && boundWindow) {
        await api.stop_scheduler();
        await api.start_scheduler(boundWindow.name, false);
      }
    } catch {}
  };

  const handleToggleGpuTemplates = async () => {
    try {
      const nv = !gpuTemplates;
      setGpuTemplates(nv);
      if (api) await api.set_config('use_gpu_templates', nv ? '1' : '0');
      if (isScriptRunning && boundWindow) {
        await api.stop_scheduler();
        await api.start_scheduler(boundWindow.name, false);
      }
    } catch {}
  };

  const handleToggleGpuCursor = async () => {
    try {
      const nv = !gpuCursor;
      setGpuCursor(nv);
      if (api) await api.set_config('use_gpu_cursor', nv ? '1' : '0');
      if (isScriptRunning && boundWindow) {
        await api.stop_scheduler();
        await api.start_scheduler(boundWindow.name, false);
      }
    } catch {}
  };

  const handleToggleGpuAuto = async () => {
    try {
      const nv = !gpuAuto;
      setGpuAuto(nv);
      if (api) await api.set_config('use_gpu_auto', nv ? '1' : '0');
      if (isScriptRunning && boundWindow) {
        await api.stop_scheduler();
        await api.start_scheduler(boundWindow.name, false);
      }
    } catch {}
  };

  useEffect(() => {
    let timer: any;
    let since = 0;
    const poll = async () => {
      try {
        if (api) {
          const logs = await api.get_logs(since, 200);
          if (logs && logs.length) {
            since = logs[logs.length - 1].id;
            logs.forEach((l: any) => addLog(l.message, (l.type as any) || 'info'));
          }
        }
      } catch {}
    };
    timer = setInterval(poll, 600);
    return () => clearInterval(timer);
  }, [addLog]);


  // --- Render Helpers ---
  const filteredTemplates = templates.filter(t => t.type === templateTypeFilter);
  const selectedTemplate = templates.find(t => t.id === selectedTemplateId);

  return (
    <div className="flex flex-col h-screen bg-gray-50 text-gray-800 font-sans selection:bg-blue-100">
      
      {/* Toast Container */}
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* 1. TOP BAR: Window Binding */}
      <header className="bg-white border-b shadow-sm px-6 py-3 flex items-center justify-between shrink-0 z-10">
        <div className="flex items-center gap-4 flex-1">
            <div className="flex items-center gap-2 text-blue-600 font-bold text-lg mr-4 select-none">
                <Monitor className="w-6 h-6" />
                <span>AutoScript</span>
            </div>
            
            <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-md border border-gray-200">
                <select 
                    className="bg-transparent text-sm font-medium text-gray-700 focus:outline-none px-2 py-1 w-64 cursor-pointer"
                    value={selectedWindowId}
                    onChange={(e) => setSelectedWindowId(e.target.value)}
                    disabled={!!boundWindow}
                >
                    <option value="">-- 选择目标进程 --</option>
                    {windows.map(w => (
                        <option key={w.id} value={w.id}>{w.name} ({w.hwnd})</option>
                    ))}
                </select>
            </div>

            <div className="flex items-center gap-2">
                <Tooltip content="刷新当前运行的窗口列表">
                    <button 
                        onClick={handleRefreshWindows} 
                        className="p-2 text-gray-500 hover:bg-gray-100 rounded-md transition-colors"
                    >
                        <RefreshCcw size={18} />
                    </button>
                </Tooltip>

                {!boundWindow ? (
                     <Tooltip content="锁定选中的窗口以进行操作">
                        <button 
                            onClick={handleBindWindow}
                            className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-md shadow-sm transition-colors"
                        >
                            <Link size={16} /> 绑定窗口
                        </button>
                     </Tooltip>
                ) : (
                    <Tooltip content="解除当前窗口的锁定状态">
                        <button 
                            onClick={handleUnbindWindow}
                            className="flex items-center gap-2 px-4 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-sm font-medium rounded-md transition-colors"
                        >
                            <Link2Off size={16} /> 解绑: {boundWindow.name}
                        </button>
                    </Tooltip>
                )}
            </div>
        </div>

        {/* Status Indicator */}
        <div className="flex items-center gap-3">
          <Tooltip content="按 F5 快捷键切换运行状态" position="left">
              <div className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-help ${isScriptRunning ? 'bg-green-100 text-green-700 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200'}`}>
                  {isScriptRunning ? (
                      <><Play size={12} fill="currentColor" /> 运行中 (F5)</>
                  ) : (
                      <><Pause size={12} fill="currentColor" /> 已停止 (F5)</>
                  )}
              </div>
          </Tooltip>
          <div className="flex items-center gap-2 bg-gray-100 px-2 py-1 rounded-md border">
            <button onClick={handleToggleGpuGlobal} className={`px-2 py-1 text-xs rounded ${gpuGlobal ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 border'}`}>GPU全局</button>
            <button onClick={handleToggleGpuTemplates} className={`px-2 py-1 text-xs rounded ${gpuTemplates ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 border'}`}>GPU模板</button>
            <button onClick={handleToggleGpuCursor} className={`px-2 py-1 text-xs rounded ${gpuCursor ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 border'}`}>GPU鼠标</button>
            <button onClick={handleToggleGpuAuto} className={`px-2 py-1 text-xs rounded ${gpuAuto ? 'bg-emerald-600 text-white' : 'bg-white text-gray-700 border'}`}>GPU自动</button>
          </div>
        </div>
      </header>

      {/* 2. MAIN CONTENT AREA */}
      <main className="flex-1 flex overflow-hidden">
         {/* Navigation Tabs */}
         <nav className="w-20 bg-white border-r flex flex-col items-center py-6 gap-6 shrink-0 z-0">
            <Tooltip content="管理图片识别模板" position="right">
                <button 
                    onClick={() => setCurrentTab('templates')}
                    className={`p-3 rounded-xl transition-all ${currentTab === 'templates' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}
                >
                    <LayoutTemplate size={24} />
                </button>
            </Tooltip>
            
            <Tooltip content="校准鼠标模拟点击坐标" position="right">
                <button 
                    onClick={() => setCurrentTab('calibration')}
                    className={`p-3 rounded-xl transition-all ${currentTab === 'calibration' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}
                >
                    <MousePointer2 size={24} />
                </button>
            </Tooltip>
            
            <Tooltip content="查看系统运行日志" position="right">
                <button 
                    onClick={() => setCurrentTab('logs')}
                    className={`p-3 rounded-xl transition-all ${currentTab === 'logs' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-50'}`}
                >
                    <ScrollText size={24} />
                </button>
            </Tooltip>
         </nav>

         {/* Tab Content */}
         <div className="flex-1 bg-gray-50 p-6 overflow-hidden flex">
            
            {/* VIEW: TEMPLATES */}
            {currentTab === 'templates' && (
                <div className="flex-1 bg-white rounded-lg border shadow-sm flex overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                    {/* List Column */}
                    <div className="w-80 border-r flex flex-col bg-gray-50/50">
                        <div className="p-4 border-b bg-white">
                            <h2 className="font-semibold text-gray-800 mb-4">模板管理器</h2>
                            <div className="flex gap-2 mb-2">
                                <button 
                                    onClick={() => setTemplateTypeFilter('target')}
                                    className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-all ${templateTypeFilter === 'target' ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                                >
                                    目标图片
                                </button>
                                <button 
                                    onClick={() => setTemplateTypeFilter('mouse')}
                                    className={`flex-1 py-1.5 text-xs font-medium rounded-md border transition-all ${templateTypeFilter === 'mouse' ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                                >
                                    鼠标图标
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-2">
                            {filteredTemplates.length === 0 && (
                                <div className="text-center text-gray-400 text-sm mt-10">未找到相关模板</div>
                            )}
                            {filteredTemplates.map(t => (
                                <div 
                                    key={t.id}
                                    onClick={() => setSelectedTemplateId(t.id)}
                                    className={`group flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${selectedTemplateId === t.id ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-100' : 'bg-white border-gray-200 hover:border-blue-200 hover:shadow-sm'}`}
                                >
                                    <div className="flex items-center gap-3 overflow-hidden">
                                        <div className="w-10 h-10 bg-gray-200 rounded overflow-hidden shrink-0 border relative">
                                            <img src={t.imageUrl} alt="" className="w-full h-full object-cover" />
                                            {t.selectionType === 'poly' && (
                                                <div className="absolute top-0 right-0 bg-blue-500 text-white p-0.5 rounded-bl shadow-sm">
                                                    <Pentagon size={8} />
                                                </div>
                                            )}
                                        </div>
                                        <div className="truncate">
                                            <div className="text-sm font-medium text-gray-800 truncate">{t.name}</div>
                                            <div className="text-xs text-gray-500 flex items-center gap-1">
                                                {new Date(t.createdAt).toLocaleTimeString()}
                                            </div>
                                        </div>
                                    </div>
                                    <Tooltip content="删除此模板" position="left">
                                        <button 
                                            onClick={(e) => { e.stopPropagation(); handleDeleteTemplate(t.id); }}
                                            className="text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 hover:bg-red-50 rounded"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </Tooltip>
                                </div>
                            ))}
                        </div>
                        <div className="p-4 border-t bg-white">
                             <Tooltip content="从绑定窗口截取新模板">
                                <button 
                                    onClick={handleOpenCapture}
                                    className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium flex items-center justify-center gap-2 shadow-sm transition-all"
                                >
                                    <Plus size={16} /> 创建新模板
                                </button>
                             </Tooltip>
                        </div>
                    </div>

                    {/* Preview Column */}
                    <div className="flex-1 flex flex-col bg-white">
                        {selectedTemplate ? (
                            <div className="flex-1 p-8 flex flex-col items-center justify-center animate-in fade-in duration-300">
                                <div className="mb-6 relative group shadow-lg rounded-lg overflow-hidden border bg-gray-100">
                                    <img src={selectedTemplate.imageUrl} alt="Preview" className="max-w-md max-h-[50vh] object-contain" />
                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white font-medium backdrop-blur-sm">
                                        预览大图
                                    </div>
                                    {selectedTemplate.selectionType === 'poly' && (
                                        <div className="absolute top-2 right-2 bg-blue-600 text-white px-2 py-1 rounded text-xs font-medium flex items-center gap-1">
                                            <Pentagon size={12} /> 多边形
                                        </div>
                                    )}
                                </div>
                                <div className="text-center">
                                    <h3 className="text-xl font-bold text-gray-800">{selectedTemplate.name}</h3>
                                    <p className="text-gray-500 text-sm mt-1 font-mono">ID: {selectedTemplate.id}</p>
                                    <p className="text-gray-500 text-sm mt-1">
                                        类型: {selectedTemplate.type === 'target' ? '目标识别' : '鼠标光标'}
                                    </p>
                                    <p className="text-gray-400 text-xs mt-0.5">
                                        区域: {selectedTemplate.selectionType === 'rect' ? '矩形' : `多边形 (${selectedTemplate.selectionPoints?.length || 0} 点)`}
                                    </p>
                                    
                                    {selectedTemplate.type === 'mouse' && (
                                        <div className={`mt-4 inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium ${selectedTemplate.isCalibrated ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                            {selectedTemplate.isCalibrated ? <CheckCircle2 size={14} /> : <Target size={14} />}
                                            {selectedTemplate.isCalibrated ? '已校准' : '未校准'}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center text-gray-300">
                                <Search size={64} className="mb-4 text-gray-200" />
                                <p className="text-lg font-medium">选择一个模板以查看详情</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* VIEW: MOUSE CALIBRATION */}
            {currentTab === 'calibration' && (
                <div className="flex-1 bg-white rounded-lg border shadow-sm flex overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                    {/* List */}
                    <div className="w-80 border-r flex flex-col bg-gray-50/50">
                        <div className="p-4 border-b bg-white">
                             <h2 className="font-semibold text-gray-800 mb-1">鼠标校准</h2>
                             <p className="text-xs text-gray-500">选择一个鼠标模板以定义点击热点。</p>
                        </div>
                        <div className="flex-1 overflow-y-auto p-2 space-y-2">
                             {templates.filter(t => t.type === 'mouse').length === 0 && (
                                <div className="text-center text-gray-400 text-sm mt-10">无鼠标模板。<br/>请在模板管理器中添加。</div>
                            )}
                             {templates.filter(t => t.type === 'mouse').map(t => (
                                <div 
                                    key={t.id}
                                    onClick={() => setSelectedTemplateId(t.id)}
                                    className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-all ${selectedTemplateId === t.id ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-100' : 'bg-white border-gray-200 hover:border-blue-200'}`}
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 bg-gray-200 rounded overflow-hidden shrink-0 border relative">
                                            <img src={t.imageUrl} alt="" className="w-full h-full object-cover" />
                                        </div>
                                        <div>
                                            <div className="text-sm font-medium text-gray-800">{t.name}</div>
                                            <div className="text-xs text-gray-500">
                                                {t.isCalibrated ? (
                                                    <span className="text-green-600 flex items-center gap-1"><CheckCircle2 size={10} /> 已校准</span>
                                                ) : (
                                                    <span className="text-amber-600 flex items-center gap-1"><Target size={10} /> 待定</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    {t.isCalibrated && <CheckCircle2 className="text-green-500" size={18} />}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Calibration Area */}
                    <div className="flex-1 flex flex-col bg-white relative">
                        {selectedTemplate && selectedTemplate.type === 'mouse' ? (
                            <div className="flex-1 flex flex-col animate-in fade-in duration-300">
                                <div className="p-4 border-b flex justify-between items-center bg-gray-50">
                                    <h3 className="font-medium text-gray-800">校准工作台</h3>
                                    <div className="text-xs text-gray-500 flex items-center gap-2">
                                        <Crosshair size={14} /> 点击图片以设置鼠标精确落点
                                    </div>
                                </div>
                                <div className="flex-1 flex items-center justify-center bg-gray-100 overflow-auto p-8 relative">
                                    <div className="absolute top-4 right-4 bg-white/90 backdrop-blur p-2 rounded border text-xs text-gray-500 pointer-events-none z-10">
                                        移动鼠标查看十字线，点击确认
                                    </div>
                                    <div 
                                        className="relative shadow-2xl cursor-crosshair border-4 border-white select-none ring-1 ring-black/10"
                                        onClick={(e) => handleCalibrateClick(e, selectedTemplate)}
                                    >
                                        <img src={selectedTemplate.imageUrl} alt="Calibration Target" className="max-w-none block" />
                                        
                                        {/* Visual Marker for Calibration Point */}
                                        {selectedTemplate.calibrationPoint && (
                                            <div 
                                                className="absolute w-6 h-6 border-2 border-red-500 rounded-full -ml-3 -mt-3 flex items-center justify-center pointer-events-none animate-ping-once"
                                                style={{ left: selectedTemplate.calibrationPoint.x, top: selectedTemplate.calibrationPoint.y }}
                                            >
                                                <div className="w-0.5 h-3 bg-red-500 absolute" />
                                                <div className="h-0.5 w-3 bg-red-500 absolute" />
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="p-4 border-t bg-white">
                                    <div className="flex gap-8 text-sm text-gray-600">
                                        <div>
                                            <span className="font-bold block text-gray-900 text-xs uppercase tracking-wider mb-1">落点坐标</span>
                                            <span className="font-mono bg-gray-100 px-2 py-1 rounded">
                                                {selectedTemplate.calibrationPoint ? `${Math.round(selectedTemplate.calibrationPoint.x)}, ${Math.round(selectedTemplate.calibrationPoint.y)}` : '未设置'}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="font-bold block text-gray-900 text-xs uppercase tracking-wider mb-1">校准状态</span>
                                            {selectedTemplate.isCalibrated ? (
                                                <span className="text-green-600 font-medium">Ready (就绪)</span>
                                            ) : (
                                                <span className="text-amber-500 font-medium">Pending (等待输入)</span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                             <div className="flex-1 flex flex-col items-center justify-center text-gray-300">
                                <MousePointer2 size={64} className="mb-4 text-gray-200" />
                                <p className="text-lg font-medium">选择一个鼠标模板进行校准</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* VIEW: LOGS */}
            {currentTab === 'logs' && (
                <div className="flex-1 bg-white rounded-lg border shadow-sm flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                    <div className="p-4 border-b bg-gray-50 flex justify-between items-center">
                        <h2 className="font-semibold text-gray-800">系统日志</h2>
                        <Tooltip content="清除所有历史日志">
                            <button 
                                onClick={() => { setLogs([]); notify('日志已清空', 'info'); }} 
                                className="text-xs text-red-600 hover:text-red-800 hover:underline px-2 py-1"
                            >
                                清空日志
                            </button>
                        </Tooltip>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 font-mono text-sm space-y-1">
                        {logs.length === 0 && <div className="text-gray-400 italic text-center mt-10">暂无日志记录。</div>}
                        {logs.map(log => (
                            <div key={log.id} className="flex gap-3 border-b border-gray-50 pb-1 last:border-0 hover:bg-gray-50 px-2 rounded-sm">
                                <span className="text-gray-400 select-none w-20 shrink-0">{log.timestamp}</span>
                                <span className={`
                                    ${log.type === 'error' ? 'text-red-600 font-bold' : ''}
                                    ${log.type === 'warning' ? 'text-amber-600' : ''}
                                    ${log.type === 'success' ? 'text-emerald-600' : ''}
                                    ${log.type === 'info' ? 'text-gray-700' : ''}
                                `}>
                                    {log.message}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

         </div>
      </main>

      {/* Capture Modal */}
      <CaptureModal 
        isOpen={isCaptureModalOpen}
        onClose={() => setIsCaptureModalOpen(false)}
        onSave={handleSaveNewTemplate}
        boundWindowName={boundWindow?.name || null}
      />

    </div>
  );
};

export default App;
