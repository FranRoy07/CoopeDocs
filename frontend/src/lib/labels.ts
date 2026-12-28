const ROLE_LABELS: Record<string, string> = {
  owner: 'Propietario',
  editor: 'Editor',
  commenter: 'Comentarista',
  viewer: 'Lector',
};

const VERB_LABELS: Record<string, string> = {
  'document.created': 'Documento creado',
  'document.renamed': 'Documento renombrado',
  'document.trashed': 'Documento enviado a la papelera',
  'document.restored': 'Documento restaurado',
  'document.purged': 'Documento eliminado definitivamente',
  'document.imported': 'Documento importado',
  'design.changed': 'Diseño de colección actualizado',
  'design.reset': 'Diseño de colección restaurado',
  'invitation.created': 'Invitación enviada',
  'invitation.revoked': 'Invitación revocada',
  'invitation.accepted': 'Invitación aceptada',
  'member.role_changed': 'Rol de miembro actualizado',
  'member.removed': 'Miembro retirado',
  'permission.created': 'Permiso directo otorgado',
  'permission.deleted': 'Permiso directo retirado',
  'comment.created': 'Comentario agregado',
  'snapshot.restored': 'Versión restaurada',
};

export function roleLabel(role?: string | null): string {
  if (!role) return 'Sin rol';
  return ROLE_LABELS[role.toLowerCase()] ?? role;
}

export function activityVerbLabel(verb?: string | null, fallback?: string | null): string {
  if (fallback && fallback !== verb) return fallback;
  if (!verb) return 'Actividad';
  return VERB_LABELS[verb] ?? verb;
}

const INVITATION_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
  revoked: 'Revocada',
  expired: 'Vencida',
};

export function invitationStatusLabel(status?: string | null): string {
  if (!status) return '';
  return INVITATION_STATUS_LABELS[status.toLowerCase()] ?? status;
}
