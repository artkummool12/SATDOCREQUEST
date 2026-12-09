import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Upload, Check, BookmarkCheck } from 'lucide-react';

interface SignaturePadProps {
  value: string;
  onChange: (dataUrl: string) => void;
  savedSignature?: string | null;
  label?: string;
  rememberInProfile?: boolean;
  onToggleRemember?: (remember: boolean) => void;
  onSaveProfileSignature?: () => Promise<void>;
  savingProfileSignature?: boolean;
}

const MAX_SIG_WIDTH = 560;
const MAX_SIG_HEIGHT = 220;
const MAX_SAFE_DATAURL_BYTES = 260_000;

async function compressSignatureFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
      }
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.readAsDataURL(file);
  });

  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }

  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(
        MAX_SIG_WIDTH / (img.width || MAX_SIG_WIDTH),
        MAX_SIG_HEIGHT / (img.height || MAX_SIG_HEIGHT),
        1
      );
      const targetW = Math.max(1, Math.round((img.width || 400) * ratio));
      const targetH = Math.max(1, Math.round((img.height || 160) * ratio));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      // Try PNG first to preserve transparent backgrounds
      const pngUrl = canvas.toDataURL('image/png');
      if (pngUrl.length <= MAX_SAFE_DATAURL_BYTES) {
        resolve(pngUrl);
        return;
      }

      // Fallback to WebP if PNG is still large (e.g. mobile camera photo)
      const webpUrl = canvas.toDataURL('image/webp', 0.85);
      if (webpUrl.length <= MAX_SAFE_DATAURL_BYTES && webpUrl.startsWith('data:image/webp')) {
        resolve(webpUrl);
        return;
      }

      // Final JPEG fallback with white background
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  value,
  onChange,
  savedSignature,
  label = 'ลายมือชื่ออิเล็กทรอนิกส์ (E-Signature)',
  rememberInProfile,
  onToggleRemember,
  onSaveProfileSignature,
  savingProfileSignature = false,
}) => {
  const [mode, setMode] = useState<'draw' | 'upload'>('draw');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [processingUpload, setProcessingUpload] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const hasDrawnRef = useRef(false);
  const userClearedRef = useRef(false);

  // Auto-populate saved signature when available and user hasn't cleared it
  useEffect(() => {
    if (savedSignature && !value && !userClearedRef.current) {
      onChange(savedSignature);
    }
  }, [savedSignature, value, onChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = (rect.width || 460) * dpr;
    canvas.height = (rect.height || 140) * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#0f172a';
    }
  }, [mode]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    hasDrawnRef.current = true;
    userClearedRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas && hasDrawnRef.current) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    hasDrawnRef.current = false;
    userClearedRef.current = true;
    onChange('');
  };

  const handleUseSaved = () => {
    if (!savedSignature) return;
    userClearedRef.current = false;
    setUploadError(null);
    onChange(savedSignature);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setProcessingUpload(true);
    userClearedRef.current = false;
    try {
      const compressed = await compressSignatureFile(file);
      if (compressed.length > 480_000) {
        setUploadError('ไฟล์รูปมีขนาดใหญ่เกินไป กรุณาเลือกไฟล์รูปลายเซ็นขนาดเล็กลง');
        return;
      }
      onChange(compressed);
    } catch (err: any) {
      setUploadError(err?.message || 'ไม่สามารถอ่านรูปลายเซ็นได้');
    } finally {
      setProcessingUpload(false);
      e.target.value = '';
    }
  };

  const isUsingSavedSignature = Boolean(savedSignature && value === savedSignature);

  return (
    <div className="border border-slate-200 rounded-lg bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
        <span className="text-sm font-semibold text-slate-900">{label}</span>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('draw')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'draw'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>เซ็นชื่อบนหน้าจอ</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>อัปโหลดรูปลายเซ็น</span>
          </button>
        </div>
      </div>

      {isUsingSavedSignature && (
        <div className="mb-3 px-3 py-2 rounded-md border border-emerald-200 bg-emerald-50/70 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <BookmarkCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>ใช้ลายเซ็นที่จดจำในบัญชีอัตโนมัติ (ไม่ต้องอัปโหลดซ้ำ)</span>
          </span>
          <button
            type="button"
            onClick={clearCanvas}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
          >
            เปลี่ยนลายเซ็นใหม่
          </button>
        </div>
      )}

      {mode === 'draw' ? (
        <div className="space-y-2.5">
          <div className="relative border border-dashed border-slate-300 rounded-md bg-slate-50/70 overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full h-36 touch-none cursor-crosshair block"
            />
            {!value && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 px-3 text-center">
                ลากเมาส์หรือนิ้วเพื่อลงลายมือชื่อในกรอบนี้
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>ล้างลายเซ็น</span>
              </button>
              {savedSignature && value !== savedSignature && (
                <button
                  type="button"
                  onClick={handleUseSaved}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>ใช้ลายเซ็นที่จำไว้</span>
                </button>
              )}
            </div>
            {value && !isUsingSavedSignature && (
              <span className="text-xs text-emerald-700 font-medium">
                ลายเซ็นพร้อมใช้งานแล้ว
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <label className="flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-md bg-slate-50/70 py-5 px-4 cursor-pointer hover:bg-slate-100/70 transition-colors text-center">
            <Upload className="w-5 h-5 text-slate-500 mb-1.5" />
            <span className="text-xs font-medium text-slate-700">
              {processingUpload
                ? 'กำลังปรับขนาดรูปลายเซ็น...'
                : 'แตะเพื่อเลือกไฟล์รูปลายเซ็น (ระบบปรับขนาดให้อัตโนมัติ)'}
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
          {uploadError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
              {uploadError}
            </div>
          )}
          {savedSignature && value !== savedSignature && (
            <button
              type="button"
              onClick={handleUseSaved}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>ใช้ลายเซ็นที่จำไว้ในบัญชี</span>
            </button>
          )}
        </div>
      )}

      {value && (
        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">ตัวอย่างลายเซ็นที่แนบ:</span>
          <div className="flex items-center gap-2">
            <img
              src={value}
              alt="ตัวอย่างลายเซ็น"
              className="h-12 max-w-[180px] object-contain border border-slate-200 rounded bg-white px-2 py-1"
            />
            {onSaveProfileSignature && value !== savedSignature && (
              <button
                type="button"
                disabled={savingProfileSignature}
                onClick={async () => {
                  setSavedNotice(false);
                  await onSaveProfileSignature();
                  setSavedNotice(true);
                  window.setTimeout(() => setSavedNotice(false), 3500);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-50"
              >
                <BookmarkCheck className="w-3.5 h-3.5" />
                <span>{savingProfileSignature ? 'กำลังจำ...' : 'จำไว้ใช้ครั้งถัดไป'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {savedNotice && (
        <div className="mt-2.5 px-3 py-1.5 rounded-md border border-emerald-200 bg-emerald-50 text-xs text-emerald-800 font-medium flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>บันทึกลายเซ็นประจำตัวลง Firestore เรียบร้อยแล้ว</span>
        </div>
      )}

      {typeof rememberInProfile === 'boolean' && onToggleRemember && (
        <label className="mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={rememberInProfile}
            onChange={(e) => onToggleRemember(e.target.checked)}
            className="accent-blue-900 w-3.5 h-3.5 rounded"
          />
          <span>จดจำลายเซ็นนี้ไว้กับบัญชีของฉัน (ไม่ต้องอัปโหลดใหม่ในครั้งถัดไป)</span>
        </label>
      )}
    </div>
  );
};
