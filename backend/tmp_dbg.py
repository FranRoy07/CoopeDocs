from rest_framework.test import APIClient
from apps.accounts.models import User
from apps.documents.models import Collection, Document
from apps.workspaces.models import Workspace, WorkspaceMembership, WorkspaceRole

owner = User.objects.create_user(email='dbg3@example.com', password='pass12345!')
ws = Workspace.objects.create(name='Dbg3', owner=owner)
WorkspaceMembership.objects.create(workspace=ws, user=owner, role=WorkspaceRole.OWNER)
col = Collection.objects.create(workspace=ws, name='C')
doc = Document.objects.create(workspace=ws, collection=col, title='T', created_by=owner)
client = APIClient()
client.force_authenticate(user=owner)
r1 = client.get(f'/api/v1/documents/{doc.id}/export/')
print('r1', r1.status_code)
# check document still exists
doc.refresh_from_db()
print('deleted_at', doc.deleted_at)
r2 = client.get(f'/api/v1/documents/{doc.id}/export/?format=html')
print('r2', r2.status_code)
print(r2.content[:120])
