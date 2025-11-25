export type WindowProcess = {
  id: string;
  name: string;
  hwnd: string; // Handle window ID
};

export type TemplateType = 'target' | 'mouse';
export type SelectionType = 'rect' | 'poly';

export type Template = {
  id: string;
  name: string;
  type: TemplateType;
  imageUrl: string;
  createdAt: number;
  // For mouse calibration
  isCalibrated?: boolean;
  calibrationPoint?: { x: number; y: number }; // Relative coordinates on the image
  
  // Selection Data
  selectionType: SelectionType;
  selectionRect: { x: number; y: number; width: number; height: number }; // Bounding box for both types
  selectionPoints?: { x: number; y: number }[]; // Only for poly
};

export type LogEntry = {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
};

export type TabView = 'templates' | 'calibration' | 'logs';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export type ToastMessage = {
  id: string;
  message: string;
  type: ToastType;
};