import type { Editor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';

function selectedImageElement(editor: Editor): HTMLImageElement | null {
  const selection = editor.state.selection;
  if (!(selection instanceof NodeSelection)) return null;
  const dom = editor.view.nodeDOM(selection.from);
  if (!(dom instanceof HTMLElement)) return null;
  if (dom instanceof HTMLImageElement) return dom;
  return dom.querySelector('img');
}

export function syncSelectedImageDomSize(
  editor: Editor | null,
  width: number | null,
  height: number | null,
): void {
  if (!editor) return;
  const img = selectedImageElement(editor);
  if (!img) return;
  img.style.width = width ? `${width}px` : '';
  img.style.height = height ? `${height}px` : '';
}

/** Achica/agranda la imagen seleccionada manteniendo proporción (factores 0.8 / 1.25). */
export function resizeSelectedImage(editor: Editor | null, factor: number): void {
  if (!editor?.isActive('image')) return;
  const attrs = editor.getAttributes('image') as { width?: number | null; height?: number | null };
  let current = Number(attrs.width) || 0;
  const img = selectedImageElement(editor);
  if (!current && img) current = img.getBoundingClientRect().width || img.naturalWidth || 420;
  if (!current) current = 420;
  const nextWidth = Math.max(60, Math.min(1600, Math.round(current * factor)));
  const ratio =
    attrs.width && attrs.height
      ? Number(attrs.height) / Number(attrs.width)
      : img && img.naturalWidth && img.naturalHeight
        ? img.naturalHeight / img.naturalWidth
        : null;
  const nextHeight = ratio ? Math.max(40, Math.round(nextWidth * ratio)) : null;
  editor
    .chain()
    .focus()
    .updateAttributes('image', { width: nextWidth, height: nextHeight })
    .run();
  syncSelectedImageDomSize(editor, nextWidth, nextHeight);
}

export function resetSelectedImageSize(editor: Editor | null): void {
  if (!editor?.isActive('image')) return;
  editor.chain().focus().updateAttributes('image', { width: null, height: null }).run();
  syncSelectedImageDomSize(editor, null, null);
}
