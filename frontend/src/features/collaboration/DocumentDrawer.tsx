import type { ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import DocumentTools, { type DocumentToolsTab } from './DocumentTools';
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
}) {
  if (hidden) return null;
  const activeItem = RAIL_ITEMS.find((item) => item.id === activeTab) ?? null;
  const renderTabButton = (item: RailItem, variant: 'rail' | 'sheet') => {
    const active = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={active}
        aria-label={item.label}
        title={item.label}
        className={variant === 'rail' ? `doc-rail-btn ${active ? 'is-active' : ''}` : `doc-sheet-tab ${active ? 'is-active' : ''}`}
        onClick={() => onSelect(item.id)}
      >
        {item.icon}
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <>
      <nav
        className={`doc-rail no-print ${activeTab ? 'is-open' : ''}`}
        aria-label="Herramientas del documento"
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
            className="doc-drawer no-print"
            role="region"
            aria-label={`Panel: ${activeItem.label}`}
          >
            <header className="doc-drawer-head">
              <div className="flex min-w-0 items-center gap-2">
                <span className="doc-drawer-icon" aria-hidden="true">{activeItem.icon}</span>
                <p className="truncate text-sm font-semibold">{activeItem.label}</p>
              </div>
              <button
                type="button"
                className="doc-icon-btn"
                aria-label="Cerrar panel"
                title="Cerrar panel"
                onClick={() => onSelect(null)}
              >
                <CloseIcon />
              </button>
            </header>
            <div className="doc-drawer-tabs no-print" role="tablist" aria-label="Secciones del panel">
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
              />
            </div>
          </aside>
        </>
      ) : null}
    </>
  );
}
