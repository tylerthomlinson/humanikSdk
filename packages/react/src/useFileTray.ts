/**
 * `useFileTray` (since 0.8.0): the files waiting to go with the next message, however they came:
 * dropped, pasted or picked. It holds the files, the limits and the drag state; you draw the tray.
 *
 *   const tray = useFileTray();
 *   <div {...tray.dropProps}>
 *     {tray.isDragging && <p>Drop to attach</p>}
 *     <textarea onPaste={tray.onPaste} />
 *     <input type="file" multiple onChange={(e) => tray.add(e.target.files ?? [])} />
 *   </div>
 *   if (await chat.send(text, { files: tray.files })) tray.clear();
 *
 * The same behaviour as HumaChat's console (hos-frontend `FileDrop.tsx` and `lib/uploads/fileTray.ts`).
 */

import { useCallback, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';

const MB = 1024 * 1024;

export interface FileTrayOptions {
  /** Default 20, HumaChat's most for one message. */
  maxFiles?: number;
  /** Default 50 MB. */
  maxFileBytes?: number;
  /** All the files together. Default 100 MB. Set the same limits on your route handler. */
  maxTotalBytes?: number;
  /** Ignore drops and pastes, for example while the chat is not connected. */
  disabled?: boolean;
}

/** A file that was not added, and the limit it met. Show these, or a file disappears with no word. */
export interface LeftOutFile {
  name: string;
  size: number;
  reason: 'too_big' | 'too_many' | 'over_total' | 'empty';
}

export interface FileTray {
  files: File[];
  /** Which of the last added files did not fit. */
  leftOut: LeftOutFile[];
  add: (files: Iterable<File> | ArrayLike<File>) => void;
  remove: (index: number) => void;
  clear: () => void;
  /** Files are being dragged over the element that has `dropProps`. */
  isDragging: boolean;
  /** Spread on the element that takes the drop. */
  dropProps: {
    onDragEnter: (e: DragEvent) => void;
    onDragLeave: (e: DragEvent) => void;
    onDragOver: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
  };
  /** For the text box: pasted files join the tray, pasted text stays text. */
  onPaste: (e: ClipboardEvent) => void;
}

export function useFileTray(options: FileTrayOptions = {}): FileTray {
  const optsRef = useRef(options);
  optsRef.current = options;
  const [files, setFiles] = useState<File[]>([]);
  const [leftOut, setLeftOut] = useState<LeftOutFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  // Read by `add`, so two adds before a render both count.
  const current = useRef<File[]>([]);
  // Enter and leave fire for every child the pointer crosses: count them, or the overlay flickers.
  const depth = useRef(0);

  const show = useCallback((next: File[], out: LeftOutFile[]) => {
    current.current = next;
    setFiles(next);
    setLeftOut(out);
  }, []);

  const add = useCallback(
    (incoming: Iterable<File> | ArrayLike<File>) => {
      const r = addWithinLimits(current.current, Array.from(incoming), optsRef.current);
      show(r.files, r.leftOut);
    },
    [show],
  );
  const remove = useCallback((index: number) => show(current.current.filter((_, i) => i !== index), []), [show]);
  const clear = useCallback(() => show([], []), [show]);

  const dropProps = useMemo(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    // Dragged text or links are left to the browser.
    const take = (e: DragEvent) => {
      if (!hasFiles(e)) return false;
      // Also when disabled: otherwise the browser opens the dropped file in place of the page.
      e.preventDefault();
      return !optsRef.current.disabled;
    };
    return {
      onDragEnter: (e: DragEvent) => {
        if (!take(e)) return;
        depth.current += 1;
        setIsDragging(true);
      },
      onDragLeave: (e: DragEvent) => {
        if (!take(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setIsDragging(false);
      },
      onDragOver: (e: DragEvent) => void take(e),
      onDrop: (e: DragEvent) => {
        const taken = take(e);
        depth.current = 0;
        setIsDragging(false);
        if (taken) add(e.dataTransfer.files);
      },
    };
  }, [add]);

  const onPaste = useCallback(
    (e: ClipboardEvent) => {
      const pasted = e.clipboardData?.files;
      if (!pasted || pasted.length === 0 || optsRef.current.disabled) return;
      e.preventDefault();
      add(pasted);
    },
    [add],
  );

  return { files, leftOut, add, remove, clear, isDragging, dropProps, onPaste };
}

function addWithinLimits(current: File[], incoming: File[], o: FileTrayOptions): { files: File[]; leftOut: LeftOutFile[] } {
  const files = [...current];
  const leftOut: LeftOutFile[] = [];
  let total = files.reduce((sum, f) => sum + f.size, 0);
  for (const f of incoming) {
    const reason: LeftOutFile['reason'] | null =
      f.size === 0
        ? 'empty'
        : f.size > (o.maxFileBytes ?? 50 * MB)
          ? 'too_big'
          : files.length >= (o.maxFiles ?? 20)
            ? 'too_many'
            : total + f.size > (o.maxTotalBytes ?? 100 * MB)
              ? 'over_total'
              : null;
    if (reason) {
      leftOut.push({ name: f.name, size: f.size, reason });
      continue;
    }
    files.push(f);
    total += f.size;
  }
  return { files, leftOut };
}
