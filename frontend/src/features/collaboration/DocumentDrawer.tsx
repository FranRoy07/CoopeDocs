import { useEffect, useRef, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import DocumentTools, { type DocumentToolsTab } from './DocumentTools';
import { useI18n } from '../../lib/i18n';
import {
  ActivityIcon,
  CloseIcon,
  DownloadIcon,
  EditIcon,
  EyeIcon,
  HelpIcon,
  HistoryIcon,
  ImageIcon,
  LinkIcon,
  MessageSquare,
  SettingsIcon,
  ShareIcon,
} from '../../components/EditorIcons';

type RailItem = {
  id: DocumentToolsTab;
  label: string;
  icon: ReactNode;
};

const RAIL_ITEMS: RailItem[] = [
  { id: 'comments', label: 'Comentarios', icon: <MessageSquare /> },
  { id: 'history', label: 'Historial', icon: <HistoryIcon /> },
  { id: 'export', label: 'Archivo', icon: <DownloadIcon /> },
  { id: 'share', label: 'Compartir', icon: <ShareIcon /> },
  { id: 'edit', label: 'Editar', icon: <EditIcon /> },
  { id: 'insert', label: 'Insertar', icon: <ImageIcon /> },
  { id: 'view', label: 'Ver', icon: <EyeIcon /> },
  { id: 'relations', label: 'Relaciones', icon: <LinkIcon /> },
  { id: 'activity', label: 'Actividad', icon: <ActivityIcon /> },
  { id: 'settings', label: 'Ajustes', icon: <SettingsIcon /> },
  { id: 'help', label: 'Ayuda', icon: <HelpIcon /> },
];

export default function DocumentDrawer({
  activeTab,
  onSelect,
  documentId,
  currentUserId,
  role,
  contentEpoch,
  commentsRevision,
  title,
  workspaceName,
  collectionName,
  workspaceId,
  editor,
  onRestore,
  onNewDocument,
  onOpenWorkspace,
  onSaveAsTemplate,
  hidden = false,
  pendingCommentAnchor,
  zoom,
  onZoomChange,
}: {
  activeTab: DocumentToolsTab | null;
  onSelect: (tab: DocumentToolsTab | null) => void;
  hidden?: boolean;
  documentId: string;
  currentUserId: string;
  role: string;
  contentEpoch: number;
  commentsRevision: number;
  title?: string;
  workspaceName?: string;
  collectionName?: string;
  workspaceId?: string;
  editor?: Editor | null;
  onRestore: (epoch: number) => void;
  onNewDocument?: () => void;
  onOpenWorkspace?: () => void;
  onSaveAsTemplate?: () => void;
  pendingCommentAnchor?: { from: number; to: number; quote: string; nonce: number } | null;
  zoom?: number;
  onZoomChange?: (next: number) => void;
}) {
  const { t } = useI18n();
  const activeItem = RAIL_ITEMS.find((item) => item.id === activeTab) ?? null;
  const drawerRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Drawer modal: Escape cierra, Tab queda atrapado dentro y al cerrar se restaura el foco.
  useEffect(() => {
    if (hidden || !activeTab) return;
    const drawer = drawerRef.current;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      drawer
        ? Array.from(
            drawer.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((element) => element.offsetParent !== null)
        : [];
    const focusTimer = window.setTimeout(() => {
      const list = focusables();
      (list[0] ?? drawer)?.focus();
    }, 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onSelectRef.current(null);
        return;
      }
      if (event.key !== 'Tab' || !drawer) return;
      const list = focusables();
      if (list.length === 0) {
        event.preventDefault();
        drawer.focus();
        return;
      }
      const first = list[0]!;
      const last = list[list.length - 1]!;
      const current = document.activeElement;
      if (event.shiftKey && (current === first || !drawer.contains(current))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (current === last || !drawer.contains(current))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [hidden, activeTab]);

  if (hidden) return null;
  const renderTabButton = (item: RailItem, variant: 'rail' | 'sheet') => {
    const active = activeTab === item.id;
    const label = t(`drawer.${item.id}`);
    return (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={active}
        aria-label={label}
        title={label}
        className={variant === 'rail' ? `doc-rail-btn ${active ? 'is-active' : ''}` : `doc-sheet-tab ${active ? 'is-active' : ''}`}
        onClick={() => onSelect(item.id)}
      >
        {item.icon}
        <span>{label}</span>
      </button>
    );
  };

  return (
    <>
      <nav
        className={`doc-rail no-print ${activeTab ? 'is-open' : ''}`}
        aria-label={t('drawer.tools')}
        role="tablist"
      >
        {RAIL_ITEMS.map((item) => renderTabButton(item, 'rail'))}
      </nav>
      {activeItem ? (
        <>
          <div
            className="doc-drawer-backdrop no-print"
            aria-hidden="true"
            onClick={() => onSelect(null)}
          />
          <aside
            ref={drawerRef}
            tabIndex={-1}
            className="doc-drawer no-print"
            role="region"
            aria-label={`Panel: ${t(`drawer.${activeItem.id}`)}`}
          >
            <header className="doc-drawer-head">
              <div className="flex min-w-0 items-center gap-2">
                <span className="doc-drawer-icon" aria-hidden="true">{activeItem.icon}</span>
                <p className="truncate text-sm font-semibold">{t(`drawer.${activeItem.id}`)}</p>
              </div>
              <button
                type="button"
                className="doc-icon-btn"
                aria-label={t('drawer.close')}
                title={t('drawer.close')}
                onClick={() => onSelect(null)}
              >
                <CloseIcon />
              </button>
            </header>
            <div className="doc-drawer-tabs no-print" role="tablist" aria-label={t('drawer.sections')}>
              {RAIL_ITEMS.map((item) => renderTabButton(item, 'sheet'))}
            </div>
            <div className="doc-drawer-body">
              <DocumentTools
                layout="full"
                hideNav
                activeTab={activeTab ?? 'edit'}
                onTabChange={(next) => onSelect(next)}
                documentId={documentId}
                currentUserId={currentUserId}
                role={role}
                contentEpoch={contentEpoch}
                commentsRevision={commentsRevision}
                title={title}
                workspaceName={workspaceName}
                collectionName={collectionName}
                workspaceId={workspaceId}
                editor={editor}
                onRestore={onRestore}
                onNewDocument={onNewDocument}
                onOpenWorkspace={onOpenWorkspace}
                onSaveAsTemplate={onSaveAsTemplate}
                pendingCommentAnchor={pendingCommentAnchor}
                zoom={zoom}
                onZoomChange={onZoomChange}
              />
            </div>
          </aside>
        </>
      ) : null}
    </>
  );
}
