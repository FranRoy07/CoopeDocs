import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface SearchHighlightRange {
  from: number;
  to: number;
}

export const searchHighlightKey = new PluginKey<DecorationSet>('searchHighlight');

export const SearchHighlight = Extension.create({
  name: 'searchHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: searchHighlightKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const ranges = tr.getMeta(searchHighlightKey) as SearchHighlightRange[] | undefined;
            if (ranges) {
              return DecorationSet.create(
                tr.doc,
                ranges.map((range) => Decoration.inline(range.from, range.to, { class: 'search-highlight' })),
              );
            }
            return old.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            return searchHighlightKey.getState(state) ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

export function setSearchHighlights(editor: Editor | null, ranges: SearchHighlightRange[]): void {
  if (!editor) return;
  const tr = editor.state.tr.setMeta(searchHighlightKey, ranges);
  editor.view.dispatch(tr);
}
