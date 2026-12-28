import { useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Paperclip, Trash2, X } from 'lucide-react';
import { Attachment } from '../types';
import { uid } from '../lib/data';

const MAX_DIM = 900;
const JPEG_QUALITY = 0.68;

function compressImageFile(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        resolve({
          id: uid(),
          name: file.name || 'Receipt photo',
          mimeType: 'image/jpeg',
          dataUrl,
          createdAt: new Date().toISOString(),
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

interface AttachmentManagerProps {
  attachments: Attachment[];
  onChange?: (next: Attachment[]) => void;
  label?: string;
  hint?: string;
  readOnly?: boolean;
  onError?: (msg: string) => void;
}

export function AttachmentManager({
  attachments,
  onChange,
  label = 'Receipts & Document Photos',
  hint = 'Compressed automatically for fast storage.',
  readOnly = false,
  onError,
}: AttachmentManagerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);
  const [preview, setPreview] = useState<Attachment | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || !files.length || !onChange) return;
    setProcessing(true);
    try {
      const added: Attachment[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const compressed = await compressImageFile(f);
        added.push(compressed);
      }
      if (added.length) {
        onChange([...attachments, ...added]);
      } else {
        onError?.('Please select image files (JPG, PNG, WebP).');
      }
    } catch {
      onError?.('Could not process one or more photos.');
    } finally {
      setProcessing(false);
      if (fileRef.current) fileRef.current.value = '';
      if (cameraRef.current) cameraRef.current.value = '';
    }
  };

  const handleRemove = (id: string) => {
    if (!onChange) return;
    onChange(attachments.filter((a) => a.id !== id));
    if (preview?.id === id) setPreview(null);
  };

  return (
    <div className="rounded-[12px] border border-line bg-[#f9fbfd] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-navy">
          <Paperclip className="h-3.5 w-3.5 text-teal" />
          <span>{label}</span>
          {attachments.length > 0 && (
            <span className="rounded-full bg-teal-soft px-2 py-0.5 text-[10px] font-extrabold text-teal">
              {attachments.length}
            </span>
          )}
        </div>

        {!readOnly && onChange && (
          <div className="flex items-center gap-1.5">
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => cameraRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-[8px] border border-line bg-white px-2.5 py-1 text-[11px] font-extrabold text-navy hover:bg-bg disabled:opacity-50"
            >
              <Camera className="h-3 w-3 text-teal" />
              Camera
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-[8px] border border-line bg-white px-2.5 py-1 text-[11px] font-extrabold text-navy hover:bg-bg disabled:opacity-50"
            >
              <ImageIcon className="h-3 w-3 text-teal" />
              {processing ? 'Saving...' : 'Upload'}
            </button>
          </div>
        )}
      </div>

      {hint && attachments.length === 0 && !readOnly && (
        <p className="mt-1.5 text-[11px] text-muted">{hint}</p>
      )}

      {attachments.length === 0 && readOnly && (
        <p className="mt-1.5 text-[11px] text-muted">No photos attached yet.</p>
      )}

      {attachments.length > 0 && (
        <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="group relative aspect-square overflow-hidden rounded-[9px] border border-line bg-white"
            >
              <button
                type="button"
                onClick={() => setPreview(att)}
                className="block h-full w-full"
                title={att.name}
              >
                <img
                  src={att.dataUrl}
                  alt={att.name}
                  className="h-full w-full object-cover transition group-hover:scale-105"
                />
              </button>
              {!readOnly && onChange && (
                <button
                  type="button"
                  onClick={() => handleRemove(att.id)}
                  aria-label="Delete photo"
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-navy/80 text-white shadow hover:bg-red"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div
          className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setPreview(null)}
        >
          <div
            className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[16px] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold text-navy">{preview.name}</p>
                <p className="text-[11px] text-muted">
                  {new Date(preview.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!readOnly && onChange && (
                  <button
                    type="button"
                    onClick={() => handleRemove(preview.id)}
                    className="inline-flex items-center gap-1 rounded-[9px] bg-red-soft px-2.5 py-1.5 text-xs font-extrabold text-red hover:brightness-95"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="rounded-[9px] border border-line bg-white p-1.5 text-ink hover:bg-bg"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-[#111827] p-3">
              <img
                src={preview.dataUrl}
                alt={preview.name}
                className="max-h-[75vh] w-auto rounded-[8px] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
