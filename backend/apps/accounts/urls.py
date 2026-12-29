from django.urls import path

from apps.accounts.views import (
    AccountDeleteView,
    AccountExportView,
    CsrfTokenView,
    EmailChangeConfirmView,
    EmailChangeRequestView,
    LoginView,
    LogoutView,
    MeView,
    PasswordChangeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    RegisterView,
)

urlpatterns = [
    path("csrf/", CsrfTokenView.as_view(), name="auth-csrf"),
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("export/", AccountExportView.as_view(), name="auth-export"),
    path("account/delete/", AccountDeleteView.as_view(), name="auth-account-delete"),
    path("password-change/", PasswordChangeView.as_view(), name="auth-password-change"),
    path("email-change/", EmailChangeRequestView.as_view(), name="auth-email-change"),
    path(
        "email-change/confirm/",
        EmailChangeConfirmView.as_view(),
        name="auth-email-change-confirm",
    ),
    path("password-reset/", PasswordResetRequestView.as_view(), name="auth-password-reset"),
    path(
        "password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="auth-password-reset-confirm",
    ),
]
