from django.urls import path

from apps.activity.views import WorkspaceActivityView
from apps.workspaces.invitations import (
    InvitationTokenView,
    WorkspaceInvitationListCreateView,
    WorkspaceInvitationRevokeView,
)
from apps.workspaces.invite_links import (
    InviteLinkTokenView,
    WorkspaceInviteLinkListCreateView,
    WorkspaceInviteLinkRevokeView,
)
from apps.workspaces.views import (
    WorkspaceDetailView,
    WorkspaceListCreateView,
    WorkspaceMemberDetailView,
    WorkspaceMemberListCreateView,
)

urlpatterns = [
    path("", WorkspaceListCreateView.as_view(), name="workspace-list"),
    path("<uuid:workspace_id>/", WorkspaceDetailView.as_view(), name="workspace-detail"),
    path(
        "<uuid:workspace_id>/members/",
        WorkspaceMemberListCreateView.as_view(),
        name="workspace-member-list",
    ),
    path(
        "<uuid:workspace_id>/members/<uuid:user_id>/",
        WorkspaceMemberDetailView.as_view(),
        name="workspace-member-detail",
    ),
    path(
        "<uuid:workspace_id>/invitations/",
        WorkspaceInvitationListCreateView.as_view(),
        name="workspace-invitation-list",
    ),
    path(
        "<uuid:workspace_id>/invitations/<uuid:invitation_id>/",
        WorkspaceInvitationRevokeView.as_view(),
        name="workspace-invitation-revoke",
    ),
    path(
        "invitation/<str:token>/",
        InvitationTokenView.as_view(),
        name="workspace-invitation-token",
    ),
    path(
        "<uuid:workspace_id>/invite-links/",
        WorkspaceInviteLinkListCreateView.as_view(),
        name="workspace-invite-links",
    ),
    path(
        "<uuid:workspace_id>/invite-links/<uuid:link_id>/",
        WorkspaceInviteLinkRevokeView.as_view(),
        name="workspace-invite-link-revoke",
    ),
    path(
        "invite-link/<str:token>/",
        InviteLinkTokenView.as_view(),
        name="workspace-invite-link-token",
    ),
    path(
        "<uuid:workspace_id>/activity/",
        WorkspaceActivityView.as_view(),
        name="workspace-activity",
    ),
]
