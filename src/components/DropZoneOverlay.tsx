import { UploadCloud } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface DropZoneOverlayProps {
  disabled?: boolean;
  onFilesDropped: (files: FileList) => void;
}

export function DropZoneOverlay({
  disabled = false,
  onFilesDropped,
}: DropZoneOverlayProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    if (disabled) {
      dragDepthRef.current = 0;
      setIsDragging(false);
      return;
    }

    const hasFiles = (event: DragEvent): boolean =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files');

    const handleDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      setIsDragging(true);
    };

    const handleDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDragging(false);
      }
    };

    const handleDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
        onFilesDropped(event.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [disabled, onFilesDropped]);

  if (!isDragging || disabled) {
    return null;
  }

  return (
    <div className="drop-overlay" role="dialog" aria-label="Drop EPUB files">
      <div className="drop-overlay-card">
        <UploadCloud size={44} strokeWidth={1.6} color="var(--accent)" />
        <h2>Drop EPUB to read</h2>
        <p>Your book is stored locally in your browser library.</p>
      </div>
    </div>
  );
}
