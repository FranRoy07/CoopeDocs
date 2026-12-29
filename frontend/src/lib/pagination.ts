import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const DOC_PAGE_WIDTH = 816;
export const DOC_PAGE_HEIGHT = 1056;
export const DOC_PAGE_GAP = 26;

export interface PageGap {
  pos: number;
  page: number;
  extra: number;
  spacer: number;
  kind: 'block' | 'inline';
}

interface PaginationState {
  gaps: PageGap[];
  decorations: DecorationSet;
}

export const paginationPluginKey = new PluginKey<PaginationState>('docPagination');

function createGapWidget(gap: PageGap): HTMLElement {
  const element = document.createElement(gap.kind === 'inline' ? 'span' : 'div');
  element.className = `doc-page-gap no-print${gap.kind === 'inline' ? ' doc-page-gap-inline' : ''}`;
  element.setAttribute('contenteditable', 'false');
  element.setAttribute('aria-hidden', 'true');
  element.style.setProperty('--gap-top', `${Math.max(0, Math.round(gap.spacer))}px`);
  element.style.setProperty('--gap-band', `${DOC_PAGE_GAP}px`);
  const band = document.createElement('span');
  band.className = 'doc-page-gap-band';
  band.textContent = `Página ${gap.page}`;
  element.appendChild(band);
  return element;
}

function buildDecorations(doc: Parameters<typeof DecorationSet.create>[0], gaps: PageGap[]): DecorationSet {
  return DecorationSet.create(
    doc,
    gaps.map((gap) =>
      Decoration.widget(gap.pos, createGapWidget(gap), {
        side: -1,
        block: gap.kind === 'block',
        key: `doc-page-gap-${gap.kind}-${gap.pos}-${gap.page}-${Math.round(gap.extra)}`,
        ignoreSelection: true,
      }),
    ),
  );
}

export const Pagination = Extension.create({
  name: 'docPagination',
  addProseMirrorPlugins() {
    return [
      new Plugin<PaginationState>({
        key: paginationPluginKey,
        state: {
          init: () => ({ gaps: [], decorations: DecorationSet.empty }),
          apply(tr, value) {
            const nextGaps = tr.getMeta(paginationPluginKey) as PageGap[] | undefined;
            if (nextGaps) {
              return {
                gaps: nextGaps,
                decorations: buildDecorations(tr.doc, nextGaps),
              };
            }
            if (!tr.docChanged) return value;
            return {
              gaps: value.gaps.map((gap) => ({ ...gap, pos: tr.mapping.map(gap.pos) })),
              decorations: value.decorations.map(tr.mapping, tr.doc),
            };
          },
        },
        props: {
          decorations(state) {
            return paginationPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
