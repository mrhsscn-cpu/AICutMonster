import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { RefreshCw, Crop, Save, X, RotateCcw, Pentagon, Search, Hand, ZoomIn, ZoomOut, Maximize } from 'lucide-react';
import { Tooltip } from './Tooltip';
import { SelectionType } from '../types';

interface CaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string, data: { rect: { x: number; y: number; width: number; height: number }, points?: { x: number; y: number }[], type: SelectionType }, imageBlob: string) => void;
  boundWindowName: string | null;
}

const CaptureModal: React.FC<CaptureModalProps> = ({ isOpen, onClose, onSave, boundWindowName }) => {
  const [templateName, setTemplateName] = useState('');
  
  // Tools
  const [activeTool, setActiveTool] = useState<SelectionType | 'hand'>('rect');
  const [lastTool, setLastTool] = useState<SelectionType>('rect');

  // Canvas State (View Transform)
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  // Image State
  const [imgDimensions, setImgDimensions] = useState<{width: number, height: number}>({width: 0, height: 0});
  const [screenshotUrl, setScreenshotUrl] = useState('');

  // Selection State (Finalized state for Preview/Save)
  // NOTE: While drawing, we DO NOT update this state to prevent re-renders. We use Refs.
  const [selection, setSelection] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [polyPoints, setPolyPoints] = useState<{ x: number; y: number }[]>([]);
  const [isPolyComplete, setIsPolyComplete] = useState(false);
  const [isHoveringStart, setIsHoveringStart] = useState(false);

  // --- REFS FOR HIGH PERFORMANCE ---
  const mousePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 }); // Current logical pos (Image Coords)
  const startPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 }); // Drawing start pos (Image Coords)
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 }); // Pan start pos (Client Coords)
  
  // Cache viewport rect to avoid getBoundingClientRect in mousemove (Major Perf Boost)
  const viewportRectRef = useRef<DOMRect | null>(null);

  // DOM Elements to update directly
  const cursorGroupRef = useRef<SVGGElement>(null); 
  const coordsTextRef = useRef<HTMLDivElement>(null); 
  const polyRubberBandRef = useRef<SVGLineElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });

  // Direct DOM Refs for Rect Tool (Drafting)
  const draftRectRef = useRef<SVGRectElement>(null);
  const draftLabelGroupRef = useRef<SVGGElement>(null);
  const draftLabelRectRef = useRef<SVGRectElement>(null);
  const draftLabelTextRef = useRef<SVGTextElement>(null);

  // --- Initialization ---

  const fitImageToScreen = useCallback(() => {
      if (!viewportRectRef.current || imgDimensions.width === 0) return;
      const vw = viewportRectRef.current.width;
      const vh = viewportRectRef.current.height;
      const padding = 60;
      const scaleX = (vw - padding) / imgDimensions.width;
      const scaleY = (vh - padding) / imgDimensions.height;
      const newScale = Math.min(scaleX, scaleY, 1);
      setScale(newScale);
      const newX = (vw - imgDimensions.width * newScale) / 2;
      const newY = (vh - imgDimensions.height * newScale) / 2;
      setPosition({ x: newX, y: newY });
  }, [imgDimensions]);

  useEffect(() => {
    // Initial rect cache
    if (viewportRef.current) {
        viewportRectRef.current = viewportRef.current.getBoundingClientRect();
    }
    
    // Resize observer for viewport to keep rect cache updated
    if (!viewportRef.current) return;
    const observer = new ResizeObserver(() => {
        if (viewportRef.current) {
            viewportRectRef.current = viewportRef.current.getBoundingClientRect();
        }
    });
    observer.observe(viewportRef.current);
    
    // Also listen to window resize as backup
    const handleResize = () => {
         if (viewportRef.current) viewportRectRef.current = viewportRef.current.getBoundingClientRect();
    };
    window.addEventListener('resize', handleResize);

    return () => {
        observer.disconnect();
        window.removeEventListener('resize', handleResize);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && imgDimensions.width > 0) fitImageToScreen();
  }, [isOpen, imgDimensions, fitImageToScreen]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
      const img = e.currentTarget;
      setImgDimensions({ width: img.naturalWidth, height: img.naturalHeight });
  };

  useEffect(() => {
    if (!isOpen || !previewContainerRef.current) return;
    const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
            setPreviewSize({ width: entry.contentRect.width, height: entry.contentRect.height });
        }
    });
    observer.observe(previewContainerRef.current);
    return () => observer.disconnect();
  }, [isOpen]);

  // --- Coordinate Logic ---

  // Optimized: Uses cached rect
  const toNative = useCallback((clientX: number, clientY: number) => {
      if (!viewportRectRef.current) return { x: 0, y: 0 };
      const rect = viewportRectRef.current;
      const vx = clientX - rect.left;
      const vy = clientY - rect.top;
      const rawX = (vx - position.x) / scale;
      const rawY = (vy - position.y) / scale;
      const x = Math.floor(Math.max(0, Math.min(imgDimensions.width, rawX)));
      const y = Math.floor(Math.max(0, Math.min(imgDimensions.height, rawY)));
      return { x, y };
  }, [position, scale, imgDimensions]);

  // --- Visual Updaters (Direct DOM) ---

  const updateRectVisuals = (x1: number, y1: number, x2: number, y2: number) => {
      if (!draftRectRef.current) return;
      
      const x = Math.min(x1, x2);
      const y = Math.min(y1, y2);
      const w = Math.abs(x2 - x1);
      const h = Math.abs(y2 - y1);

      // Update Rect
      draftRectRef.current.setAttribute('x', x.toString());
      draftRectRef.current.setAttribute('y', y.toString());
      draftRectRef.current.setAttribute('width', w.toString());
      draftRectRef.current.setAttribute('height', h.toString());
      draftRectRef.current.style.display = 'block';

      // Update Label
      if (draftLabelGroupRef.current && draftLabelTextRef.current) {
          draftLabelGroupRef.current.setAttribute('transform', `translate(${x}, ${y - (20/scale)})`);
          draftLabelGroupRef.current.style.display = 'block';
          draftLabelTextRef.current.textContent = `${w} x ${h}`;
          // Scale label parts inverse to zoom to keep size constant
          draftLabelTextRef.current.setAttribute('font-size', (10/scale).toString());
          draftLabelTextRef.current.setAttribute('x', (40/scale).toString());
          draftLabelTextRef.current.setAttribute('y', (11/scale).toString());
          if(draftLabelRectRef.current) {
              draftLabelRectRef.current.setAttribute('width', (80/scale).toString());
              draftLabelRectRef.current.setAttribute('height', (16/scale).toString());
              draftLabelRectRef.current.setAttribute('rx', (2/scale).toString());
          }
      }
  };

  const updateCursorVisuals = (x: number, y: number) => {
      // 1. Update Crosshair Transform
      if (cursorGroupRef.current) {
          cursorGroupRef.current.style.transform = `translate(${x}px, ${y}px)`;
          // Hide crosshair if panning
          cursorGroupRef.current.style.display = (isPanning || isSpacePressed || activeTool === 'hand') ? 'none' : 'block';
          // Update stroke width based on scale to keep 1px visual
          cursorGroupRef.current.style.strokeWidth = `${1/scale}px`;
      }

      // 2. Update Coords Text
      if (coordsTextRef.current) {
          coordsTextRef.current.textContent = `X: ${x}  Y: ${y}`;
      }

      // 3. Update Poly Rubber Band (The dashed line)
      if (polyRubberBandRef.current && activeTool === 'poly' && polyPoints.length > 0 && !isPolyComplete) {
          const lastPt = polyPoints[polyPoints.length - 1];
          polyRubberBandRef.current.setAttribute('x1', lastPt.x.toString());
          polyRubberBandRef.current.setAttribute('y1', lastPt.y.toString());
          polyRubberBandRef.current.setAttribute('x2', x.toString());
          polyRubberBandRef.current.setAttribute('y2', y.toString());
          polyRubberBandRef.current.setAttribute('stroke-width', (1.5/scale).toString());
          polyRubberBandRef.current.setAttribute('stroke-dasharray', `${6/scale} ${4/scale}`);
      }
  };

  // --- Input Handlers ---

  // 1. Keyboard
  useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
          if (!isOpen) return;
          
          if (e.code === 'Space' && !e.repeat && !isDrawing) {
              e.preventDefault();
              setIsSpacePressed(true);
          }

          if (e.key === 'F6') { e.preventDefault(); refreshScreenshot(); }
          
          if (e.key.startsWith('Arrow')) {
              e.preventDefault();
              const step = e.shiftKey ? 10 : 1;
              let dx = 0, dy = 0;
              if (e.key === 'ArrowLeft') dx = -step;
              if (e.key === 'ArrowRight') dx = step;
              if (e.key === 'ArrowUp') dy = -step;
              if (e.key === 'ArrowDown') dy = step;

              const prev = mousePosRef.current;
              const nx = Math.floor(Math.max(0, Math.min(imgDimensions.width, prev.x + dx)));
              const ny = Math.floor(Math.max(0, Math.min(imgDimensions.height, prev.y + dy)));
              
              mousePosRef.current = { x: nx, y: ny };
              updateCursorVisuals(nx, ny);

              // Update selection state if drawing rect
              if (activeTool === 'rect' && isDrawing) {
                   updateRectVisuals(startPosRef.current.x, startPosRef.current.y, nx, ny);
              } else if (activeTool === 'rect' && !isDrawing && selection) {
                  // Nudge existing selection? No, standard behavior is nudge cursor. 
                  // If we want to move selection, that's different tool behavior.
                  // For now, arrow keys move cursor.
              }
          }

          if (e.key === 'Enter' && activeTool === 'poly' && !isPolyComplete) {
              handlePolyClick(mousePosRef.current);
          }
          
          if (e.key === 'Escape') {
             if (isDrawing) { 
                 setIsDrawing(false); 
                 if(draftRectRef.current) draftRectRef.current.style.display = 'none';
                 if(draftLabelGroupRef.current) draftLabelGroupRef.current.style.display = 'none';
             }
             if (activeTool === 'poly') { setPolyPoints([]); setIsPolyComplete(false); }
          }
      };

      const handleKeyUp = (e: KeyboardEvent) => {
          if (e.code === 'Space') {
              setIsSpacePressed(false);
              setIsPanning(false);
          }
      };

      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      return () => {
          window.removeEventListener('keydown', handleKeyDown);
          window.removeEventListener('keyup', handleKeyUp);
      };
  }, [isOpen, isDrawing, activeTool, isPolyComplete, imgDimensions, scale, position, polyPoints, selection]);


  // 2. Mouse Wheel
  const handleWheel = (e: React.WheelEvent) => {
      if (!viewportRectRef.current) return;
      e.preventDefault();
      const zoomIntensity = 0.1;
      const delta = -Math.sign(e.deltaY);
      const zoomFactor = Math.exp(delta * zoomIntensity);
      const newScale = Math.min(32, Math.max(0.1, scale * zoomFactor));
      
      const rect = viewportRectRef.current;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const newX = mouseX - (mouseX - position.x) * (newScale / scale);
      const newY = mouseY - (mouseY - position.y) * (newScale / scale);

      setScale(newScale);
      setPosition({ x: newX, y: newY });
      
      // We need to re-update visual elements with new scale
      requestAnimationFrame(() => {
          const native = mousePosRef.current;
          updateCursorVisuals(native.x, native.y);
          if (selection) updateRectVisuals(selection.x, selection.y, selection.x + selection.width, selection.y + selection.height);
      });
  };

  // 3. Mouse Down
  const handleMouseDown = (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('.sidebar-ui')) return;
      const isHandMode = activeTool === 'hand' || isSpacePressed || e.button === 1;

      if (isHandMode) {
          setIsPanning(true);
          panStartRef.current = { x: e.clientX, y: e.clientY };
          e.preventDefault();
      } else {
          if (e.button !== 0) return;
          const native = toNative(e.clientX, e.clientY);
          
          if (activeTool === 'rect') {
              setIsDrawing(true);
              startPosRef.current = native;
              // Clear current selection state to hide static rect
              setSelection(null);
              // Initialize Draft Rect
              updateRectVisuals(native.x, native.y, native.x, native.y);
          } else if (activeTool === 'poly') {
              handlePolyClick(native);
          }
      }
  };

  // 4. Mouse Move (Optimized)
  const handleMouseMove = (e: React.MouseEvent) => {
      if (isPanning) {
          const dx = e.clientX - panStartRef.current.x;
          const dy = e.clientY - panStartRef.current.y;
          setPosition(prev => ({ x: prev.x + dx, y: prev.y + dy }));
          panStartRef.current = { x: e.clientX, y: e.clientY };
          return;
      }

      const native = toNative(e.clientX, e.clientY);
      mousePosRef.current = native;
      
      // High Performance Visual Update
      updateCursorVisuals(native.x, native.y);

      // Direct DOM Update for Rect Drawing (No React Render!)
      if (isDrawing && activeTool === 'rect') {
          updateRectVisuals(startPosRef.current.x, startPosRef.current.y, native.x, native.y);
      }

      // Check hover start for poly closing
      if (activeTool === 'poly' && polyPoints.length > 2 && !isPolyComplete) {
          const start = polyPoints[0];
          const dist = Math.sqrt(Math.pow(native.x - start.x, 2) + Math.pow(native.y - start.y, 2));
          const threshold = 10 / scale;
          const isHover = dist < threshold;
          if (isHover !== isHoveringStart) setIsHoveringStart(isHover);
          
          // Visual Cue for snapping
          if (cursorGroupRef.current) {
             cursorGroupRef.current.style.stroke = isHover ? '#10b981' : 'rgba(255,255,255,0.8)';
             cursorGroupRef.current.style.strokeWidth = isHover ? `${2/scale}px` : `${1/scale}px`;
          }
      }
  };

  // 5. Mouse Up
  const handleMouseUp = () => {
      if (isPanning) {
          setIsPanning(false);
      } else if (isDrawing && activeTool === 'rect') {
          setIsDrawing(false);
          // Finalize Selection State from Drawing Refs
          const currentPos = mousePosRef.current;
          const startPos = startPosRef.current;
          const rect = calculateRect(startPos.x, startPos.y, currentPos.x, currentPos.y);
          
          // Only set selection if it has area
          if (rect.width > 0 && rect.height > 0) {
              setSelection(rect);
          } else {
              // Hide draft if too small
              if(draftRectRef.current) draftRectRef.current.style.display = 'none';
              if(draftLabelGroupRef.current) draftLabelGroupRef.current.style.display = 'none';
          }
      }
  };

  // --- Logic Helpers ---

  const calculateRect = (x1: number, y1: number, x2: number, y2: number) => ({
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1)
  });

  const handlePolyClick = (pt: {x: number, y: number}) => {
      if (isPolyComplete) return;

      if (polyPoints.length > 2) {
           const start = polyPoints[0];
           const dist = Math.sqrt(Math.pow(pt.x - start.x, 2) + Math.pow(pt.y - start.y, 2));
           const threshold = 10 / scale;
           
           if (dist < threshold) {
               setIsPolyComplete(true);
               if(polyRubberBandRef.current) polyRubberBandRef.current.style.display = 'none';
               return;
           }
      }
      setPolyPoints(prev => [...prev, pt]);
  };

  const handleToolSwitch = (tool: SelectionType | 'hand') => {
      if (tool === 'hand') {
          if (activeTool !== 'hand') setLastTool(activeTool as SelectionType);
          setActiveTool('hand');
      } else {
          setActiveTool(tool);
          if (tool !== activeTool) {
               setSelection(null);
               setPolyPoints([]);
               setIsPolyComplete(false);
               // Clean up drafts
               if(draftRectRef.current) draftRectRef.current.style.display = 'none';
               if(draftLabelGroupRef.current) draftLabelGroupRef.current.style.display = 'none';
          }
      }
  };

  const resetSelection = () => {
      setSelection(null);
      setPolyPoints([]);
      setIsPolyComplete(false);
      setIsDrawing(false);
      if(polyRubberBandRef.current) polyRubberBandRef.current.style.display = 'block';
      if(draftRectRef.current) draftRectRef.current.style.display = 'none';
      if(draftLabelGroupRef.current) draftLabelGroupRef.current.style.display = 'none';
  };

  const refreshScreenshot = async () => {
      try {
        // @ts-ignore
        const api = (window as any).pywebview?.api;
        if (!api || !boundWindowName) return;
        const dataUrl = await api.capture_window(boundWindowName);
        setScreenshotUrl(dataUrl || '');
        resetSelection();
      } catch {}
  };

  const handleSave = () => {
       let data;
       let polyBox = null;
       
       if (activeTool === 'poly' || (activeTool === 'hand' && lastTool === 'poly')) {
            if (polyPoints.length > 0) {
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                polyPoints.forEach(p => {
                    if (p.x < minX) minX = p.x;
                    if (p.y < minY) minY = p.y;
                    if (p.x > maxX) maxX = p.x;
                    if (p.y > maxY) maxY = p.y;
                });
                polyBox = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
            }
       }

       const current = activeTool === 'hand' ? lastTool : activeTool;

       if (current === 'rect' && selection) {
           data = { rect: selection, type: 'rect' as SelectionType };
       } else if (current === 'poly' && polyBox) {
           data = { rect: polyBox, points: polyPoints, type: 'poly' as SelectionType };
       } else {
           return;
       }
       onSave(templateName, data, screenshotUrl);
       setTemplateName('');
       resetSelection();
  };

  const isValidSave = () => {
      if (!templateName) return false;
      const current = activeTool === 'hand' ? lastTool : activeTool;
      if (current === 'rect') return selection && selection.width > 0;
      if (current === 'poly') return isPolyComplete && polyPoints.length >= 3;
      return false;
  };

  // --- Preview Logic ---
  const getPreviewStyles = () => {
      const { width: cw, height: ch } = previewSize;
      if (cw === 0) return null;

      let box = null;
      let isPoly = false;
      const current = activeTool === 'hand' ? lastTool : activeTool;

      if (current === 'rect' && selection && selection.width > 0) box = selection;
      else if (current === 'poly' && polyPoints.length > 0) {
           let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
           polyPoints.forEach(p => {
               if (p.x < minX) minX = p.x;
               if (p.y < minY) minY = p.y;
               if (p.x > maxX) maxX = p.x;
               if (p.y > maxY) maxY = p.y;
           });
           box = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
           isPoly = true;
      }

      if (!box || box.width === 0) return null;

      const padding = 0.8;
      const scaleX = cw / box.width;
      const scaleY = ch / box.height;
      const s = Math.min(scaleX, scaleY) * padding;

      const displayedWidth = box.width * s;
      const displayedHeight = box.height * s;
      const ox = (cw - displayedWidth) / 2;
      const oy = (ch - displayedHeight) / 2;
      
      const bx = ox - (box.x * s);
      const by = oy - (box.y * s);

      const style: React.CSSProperties = {
          backgroundImage: `url(${screenshotUrl})`,
          backgroundSize: `${imgDimensions.width * s}px ${imgDimensions.height * s}px`,
          backgroundPosition: `${bx}px ${by}px`,
          backgroundRepeat: 'no-repeat',
          imageRendering: s > 1.5 ? 'pixelated' : 'auto'
      };
      
      if (isPoly && polyPoints.length > 0) {
          const pts = polyPoints.map(p => `${(p.x * s) + bx}px ${(p.y * s) + by}px`).join(',');
          style.clipPath = `polygon(${pts})`;
      }

      return style;
  };

  const getPolyString = (points: {x:number, y:number}[]) => points.map(p => `${p.x},${p.y}`).join(' ');

  useEffect(() => {
    if (isOpen) { refreshScreenshot(); }
  }, [isOpen]);

  if (!isOpen) return null;

  const currentTool = activeTool === 'hand' ? lastTool : activeTool;
  const cursorClass = isPanning || isSpacePressed 
    ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') 
    : (activeTool === 'hand' ? 'cursor-grab' : 'cursor-none');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-[98vw] h-[95vh] flex flex-col rounded-xl shadow-2xl overflow-hidden relative">
        
        {/* Header */}
        <header className="h-14 border-b flex items-center justify-between px-4 bg-gray-50 shrink-0 z-20 select-none">
           <div className="flex items-center space-x-2">
            <span className="font-semibold text-gray-700 flex items-center gap-2">
                <Crop size={18} /> 捕获工作台
            </span>
            <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded border border-blue-200">
              {boundWindowName || '未绑定窗口'}
            </span>
            <span className="text-xs text-gray-400 font-mono ml-2">
                {imgDimensions.width} x {imgDimensions.height} px
            </span>
          </div>

          <div className="flex items-center gap-4">
              <div className="flex bg-white border rounded-md shadow-sm p-1 gap-1">
                 <Tooltip content="矩形选框 (R)">
                    <button onClick={() => handleToolSwitch('rect')} className={`p-1.5 rounded ${currentTool === 'rect' && activeTool !== 'hand' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}>
                        <Crop size={18} />
                    </button>
                 </Tooltip>
                 <Tooltip content="多边形套索 (P)">
                    <button onClick={() => handleToolSwitch('poly')} className={`p-1.5 rounded ${currentTool === 'poly' && activeTool !== 'hand' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}>
                        <Pentagon size={18} />
                    </button>
                 </Tooltip>
                 <div className="w-px bg-gray-200 mx-1"></div>
                 <Tooltip content="抓手工具 (空格键)">
                    <button onClick={() => handleToolSwitch('hand')} className={`p-1.5 rounded ${activeTool === 'hand' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:bg-gray-100'}`}>
                        <Hand size={18} />
                    </button>
                 </Tooltip>
              </div>
              
              <div className="flex items-center gap-2 bg-gray-100 rounded-lg p-1">
                  <button onClick={() => { setScale(s => Math.max(0.1, s * 0.8)) }} className="p-1 hover:bg-white rounded"><ZoomOut size={16}/></button>
                  <span className="text-xs font-mono w-12 text-center">{Math.round(scale * 100)}%</span>
                  <button onClick={() => { setScale(s => Math.min(32, s * 1.25)) }} className="p-1 hover:bg-white rounded"><ZoomIn size={16}/></button>
                  <Tooltip content="适应屏幕 (Fit)">
                    <button onClick={fitImageToScreen} className="p-1 hover:bg-white rounded text-blue-600"><Maximize size={16}/></button>
                  </Tooltip>
              </div>

              <div className="h-6 w-px bg-gray-300 mx-2"></div>
              <button onClick={onClose} className="p-2 hover:bg-red-50 text-gray-400 hover:text-red-600 rounded transition-colors"><X size={20} /></button>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden">
            {/* CANVAS VIEWPORT */}
            <div 
                ref={viewportRef}
                className={`flex-1 bg-[#1e1e1e] relative overflow-hidden ${cursorClass}`}
                onWheel={handleWheel}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                onContextMenu={(e) => e.preventDefault()}
            >
                {/* STAGE */}
                <div 
                    style={{
                        width: imgDimensions.width,
                        height: imgDimensions.height,
                        transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
                        transformOrigin: '0 0',
                        backgroundImage: 'linear-gradient(45deg, #2a2a2a 25%, transparent 25%), linear-gradient(-45deg, #2a2a2a 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2a2a2a 75%), linear-gradient(-45deg, transparent 75%, #2a2a2a 75%)',
                        backgroundSize: '20px 20px',
                        backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                        imageRendering: scale > 1 ? 'pixelated' : 'auto', 
                        willChange: 'transform' // Hardware accel Hint
                    }}
                    className="absolute shadow-2xl"
                >
                    <img 
                        ref={imageRef}
                        src={screenshotUrl}
                        alt="Canvas"
                        className="w-full h-full block pointer-events-none select-none"
                        onLoad={handleImageLoad}
                    />

                    {/* SVG OVERLAY (Native Coords) */}
                    <svg 
                        className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                        viewBox={`0 0 ${imgDimensions.width} ${imgDimensions.height}`}
                    >
                         {/* Static Selection (Rect) - Only shown when NOT drawing */}
                         {(currentTool === 'rect' || lastTool === 'rect') && selection && !isDrawing && (
                             <>
                                <rect 
                                    x={selection.x} y={selection.y} width={selection.width} height={selection.height}
                                    fill="rgba(59, 130, 246, 0.2)"
                                    stroke="#3b82f6" strokeWidth={1.5 / scale} vectorEffect="non-scaling-stroke"
                                />
                                <g transform={`translate(${selection.x}, ${selection.y - (20/scale)})`}>
                                     <rect width={80/scale} height={16/scale} fill="#3b82f6" rx={2/scale} />
                                     <text x={40/scale} y={11/scale} textAnchor="middle" fill="white" fontSize={10/scale} fontFamily="monospace">
                                        {selection.width} x {selection.height}
                                     </text>
                                </g>
                             </>
                         )}

                         {/* DRAFT Selection (Direct DOM) - Hidden by default */}
                         <rect 
                            ref={draftRectRef}
                            display="none"
                            fill="rgba(59, 130, 246, 0.2)"
                            stroke="#3b82f6" 
                            vectorEffect="non-scaling-stroke"
                            strokeWidth={1.5/scale}
                         />
                         <g ref={draftLabelGroupRef} display="none">
                             <rect ref={draftLabelRectRef} fill="#3b82f6" />
                             <text ref={draftLabelTextRef} textAnchor="middle" fill="white" fontFamily="monospace" />
                         </g>

                         {/* Poly Tool Points */}
                         {(currentTool === 'poly' || lastTool === 'poly') && (
                             <>
                                <polyline points={getPolyString(polyPoints)} fill="none" stroke="#ef4444" strokeWidth={2 / scale} vectorEffect="non-scaling-stroke" />
                                {isPolyComplete && (
                                    <polygon points={getPolyString(polyPoints)} fill="rgba(239, 68, 68, 0.2)" stroke="none" />
                                )}
                                
                                {!isPolyComplete && polyPoints.length > 0 && (
                                    <line 
                                        ref={polyRubberBandRef}
                                        stroke="#ef4444" 
                                        strokeWidth={1.5/scale} 
                                        strokeDasharray={`${6/scale} ${4/scale}`}
                                        vectorEffect="non-scaling-stroke"
                                    />
                                )}

                                {polyPoints.map((p, i) => (
                                    <circle key={i} cx={p.x} cy={p.y} r={3/scale} fill="white" stroke="#ef4444" strokeWidth={1/scale} />
                                ))}
                             </>
                         )}

                         {/* CROSSHAIR */}
                         {!isPanning && !isSpacePressed && activeTool !== 'hand' && (
                             <g ref={cursorGroupRef} style={{ display: 'none', transition: 'none' }}>
                                 <line x1={-10000} y1={0} x2={10000} y2={0} stroke="rgba(255,255,255,0.8)" vectorEffect="non-scaling-stroke" />
                                 <line x1={0} y1={-10000} x2={0} y2={10000} stroke="rgba(255,255,255,0.8)" vectorEffect="non-scaling-stroke" />
                             </g>
                         )}
                    </svg>
                </div>

                {/* Info Overlay */}
                <div 
                    ref={coordsTextRef}
                    className="absolute bottom-4 right-4 bg-black/80 text-white px-3 py-1.5 rounded-full text-xs font-mono pointer-events-none backdrop-blur border border-white/10 shadow-lg min-w-[120px] text-center"
                >
                    Ready
                </div>
            </div>

            {/* RIGHT SIDEBAR */}
            <div className="w-72 bg-gray-50 border-l flex flex-col shadow-xl z-20 sidebar-ui">
                <div className="p-4 border-b bg-white">
                    <h3 className="font-bold text-gray-800 text-sm mb-1">选区预览</h3>
                    <div 
                        ref={previewContainerRef}
                        className="w-full h-40 bg-gray-200 rounded border border-gray-300 relative overflow-hidden"
                        style={{
                            backgroundImage: `linear-gradient(45deg, #ddd 25%, transparent 25%), linear-gradient(-45deg, #ddd 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ddd 75%), linear-gradient(-45deg, transparent 75%, #ddd 75%)`,
                            backgroundSize: '16px 16px',
                            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px'
                        }}
                    >
                         {(isValidSave() || isDrawing || polyPoints.length > 0) ? (
                            <div className="w-full h-full" style={getPreviewStyles() || {}} />
                         ) : (
                             <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs text-center p-4">
                                 {currentTool === 'rect' ? '在画布上拖拽绘制区域' : '点击画布绘制多边形'}
                             </div>
                         )}
                    </div>
                </div>

                <div className="flex-1 p-4 overflow-y-auto">
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">模板名称</label>
                    <input 
                        type="text" 
                        value={templateName}
                        onChange={(e) => setTemplateName(e.target.value)}
                        placeholder="输入名称..."
                        className="w-full border rounded px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                    
                    <div className="mt-4 space-y-2">
                        <div className="text-xs text-gray-500 bg-gray-100 p-2 rounded">
                            <p className="font-bold mb-1 text-gray-700">操作指南:</p>
                            <ul className="list-disc list-inside space-y-1">
                                <li>滚轮: 缩放画布</li>
                                <li>按住空格 + 拖拽: 平移画布</li>
                                <li>方向键: 微调光标 1px</li>
                                <li>Shift + 方向键: 移动 10px</li>
                            </ul>
                        </div>
                    </div>
                </div>

                <div className="p-4 bg-white border-t space-y-2">
                     <button 
                        onClick={refreshScreenshot}
                        className="w-full py-2 border border-gray-300 rounded text-sm text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-2"
                     >
                         <RefreshCw size={14}/> 重置画面 (F6)
                     </button>
                     <button 
                        onClick={handleSave}
                        disabled={!isValidSave()}
                        className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded text-sm font-bold shadow-sm flex items-center justify-center gap-2"
                     >
                         <Save size={16}/> 保存模板
                     </button>
                </div>
            </div>
        </div>
      </div>
    </div>
  );
};

export default CaptureModal;
