import pytest
from apps.accounts.models import User
from django.conf import settings

pytestmark = pytest.mark.django_db

PASSWORD = "ClaveSegura#2026"


def test_csrf_endpoint_returns_token_and_httponly_cookie(api_client):
    response = api_client.get("/api/v1/auth/csrf/")

    assert response.status_code == 200
    assert response.json()["csrf_token"]
    cookie = response.cookies[settings.CSRF_COOKIE_NAME]
    assert bool(cookie["httponly"]) is True
    assert cookie["samesite"] == "Lax"


def test_register_creates_normalized_user_and_authenticated_session(csrf_client, fetch_csrf):
    csrf_token = fetch_csrf(csrf_client)

    response = csrf_client.post(
        "/api/v1/auth/register/",
        {
            "email": "  Ana.Perez@Example.COM ",
            "password": PASSWORD,
            "name": "  Ana Pérez  ",
        },
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )

    assert response.status_code == 201
    body = response.json()
    assert set(body) == {"user", "csrf_token"}
    assert set(body["user"]) == {"id", "email", "name", "avatar_url", "is_staff"}
    assert body["user"]["email"] == "ana.perez@example.com"
    assert body["user"]["name"] == "Ana Pérez"
    assert body["csrf_token"]

    user = User.objects.get(email="ana.perez@example.com")
    assert user.check_password(PASSWORD)
    assert not user.is_staff
    assert user.name == "Ana Pérez"

    session_cookie = response.cookies[settings.SESSION_COOKIE_NAME]
    assert bool(session_cookie["httponly"]) is True
    assert session_cookie["samesite"] == "Lax"

    me_response = csrf_client.get("/api/v1/auth/me/")
    assert me_response.status_code == 200
    assert me_response.json()["user"]["email"] == "ana.perez@example.com"


def test_register_without_name_uses_empty_name(csrf_client, fetch_csrf):
    csrf_token = fetch_csrf(csrf_client)

    response = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "sin-nombre@example.com", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )

    assert response.status_code == 201
    assert response.json()["user"]["name"] == ""


def test_register_rejects_duplicate_email_case_insensitive(csrf_client, fetch_csrf, make_user):
    make_user(email="duplicado@example.com")
    csrf_token = fetch_csrf(csrf_client)

    response = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "DUPLICADO@example.com", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert error["message"] == "Los datos enviados no son válidos."
    assert error["fields"]["email"] == ["Ya existe una cuenta con este correo."]


def test_register_rejects_weak_password_and_invalid_email(csrf_client, fetch_csrf):
    csrf_token = fetch_csrf(csrf_client)

    weak = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "debil@example.com", "password": "12345678", "name": "Débil"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert weak.status_code == 400
    weak_error = weak.json()["error"]
    assert weak_error["code"] == "validation_error"
    assert weak_error["fields"]["password"]
    assert not User.objects.filter(email="debil@example.com").exists()

    invalid_email = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "no-es-un-correo", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert invalid_email.status_code == 400
    assert "email" in invalid_email.json()["error"]["fields"]


def test_register_requires_csrf(csrf_client):
    csrf_client.get("/api/v1/auth/csrf/")

    response = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "sin-csrf@example.com", "password": PASSWORD},
        format="json",
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"
    assert not User.objects.filter(email="sin-csrf@example.com").exists()


def test_login_me_logout_flow_and_csrf_rotation(csrf_client, fetch_csrf, make_user):
    user = make_user(email="luis@example.com", name="Luis")
    csrf_token = fetch_csrf(csrf_client)

    login_response = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": "LUIS@example.com", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )

    assert login_response.status_code == 200
    login_body = login_response.json()
    assert login_body["user"]["email"] == "luis@example.com"
    login_token = login_body["csrf_token"]
    assert login_token
    assert bool(login_response.cookies[settings.SESSION_COOKIE_NAME]["httponly"]) is True

    me = csrf_client.get("/api/v1/auth/me/")
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "luis@example.com"
    assert "password" not in me.json()["user"]

    logout_without_csrf = csrf_client.post("/api/v1/auth/logout/", format="json")
    assert logout_without_csrf.status_code == 403
    assert logout_without_csrf.json()["error"]["code"] == "csrf_failed"
    assert csrf_client.get("/api/v1/auth/me/").status_code == 200

    logout_response = csrf_client.post(
        "/api/v1/auth/logout/",
        format="json",
        HTTP_X_CSRFTOKEN=login_token,
    )
    assert logout_response.status_code == 200
    logout_token = logout_response.json()["csrf_token"]
    assert logout_token

    logged_out_me = csrf_client.get("/api/v1/auth/me/")
    assert logged_out_me.status_code == 401
    assert logged_out_me.json()["error"]["code"] == "not_authenticated"

    stale_token_login = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=login_token,
    )
    assert stale_token_login.status_code == 403
    assert stale_token_login.json()["error"]["code"] == "csrf_failed"

    relogin = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=logout_token,
    )
    assert relogin.status_code == 200


@pytest.mark.parametrize("use_existing_user", [True, False])
def test_login_returns_generic_error_without_user_enumeration(
    csrf_client,
    fetch_csrf,
    make_user,
    use_existing_user,
):
    if use_existing_user:
        make_user(email="existe@example.com")
        email = "existe@example.com"
    else:
        email = "no-existe@example.com"
    csrf_token = fetch_csrf(csrf_client)

    response = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": email, "password": "ContrasenaIncorrecta#1"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )

    assert response.status_code == 401
    assert response.json() == {
        "error": {
            "code": "authentication_failed",
            "message": "Correo o contraseña incorrectos.",
            "fields": {},
        }
    }


def test_inactive_user_cannot_login(csrf_client, fetch_csrf, make_user):
    make_user(email="inactivo@example.com", is_active=False)
    csrf_token = fetch_csrf(csrf_client)

    response = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": "inactivo@example.com", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "authentication_failed"


def test_login_requires_csrf(csrf_client, make_user):
    make_user(email="csrf-login@example.com")
    csrf_client.get("/api/v1/auth/csrf/")

    response = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": "csrf-login@example.com", "password": PASSWORD},
        format="json",
    )

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "csrf_failed"


def test_me_requires_authentication(api_client):
    response = api_client.get("/api/v1/auth/me/")

    assert response.status_code == 401
    assert response.json() == {
        "error": {
            "code": "not_authenticated",
            "message": "Debes iniciar sesión para continuar.",
            "fields": {},
        }
    }


def test_logout_requires_authentication(api_client):
    response = api_client.post("/api/v1/auth/logout/", format="json")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_auth_endpoints_are_rate_limited(csrf_client, fetch_csrf, make_user, settings):
    make_user(email="throttle@example.com")
    settings.REST_FRAMEWORK = {
        **settings.REST_FRAMEWORK,
        "DEFAULT_THROTTLE_RATES": {"auth": "2/min"},
    }
    from django.core.cache import cache

    cache.clear()
    csrf_token = fetch_csrf(csrf_client)

    for _ in range(2):
        response = csrf_client.post(
            "/api/v1/auth/login/",
            {"email": "throttle@example.com", "password": "Incorrecta#123"},
            format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        assert response.status_code == 401

    throttled = csrf_client.post(
        "/api/v1/auth/login/",
        {"email": "throttle@example.com", "password": "Incorrecta#123"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert throttled.status_code == 429
    error = throttled.json()["error"]
    assert error["code"] == "throttled"
    assert error["fields"]["retry_after"]


def test_register_rejects_password_similar_to_name_or_email(csrf_client, fetch_csrf):
    csrf_token = fetch_csrf(csrf_client)

    by_name = csrf_client.post(
        "/api/v1/auth/register/",
        {
            "email": "raul@example.com",
            "password": "raulcito",
            "name": "Raul",
        },
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert by_name.status_code == 400
    name_fields = by_name.json()["error"]["fields"]
    assert "password" in name_fields
    assert any("nombre" in message for message in name_fields["password"])
    assert not User.objects.filter(email="raul@example.com").exists()

    by_email = csrf_client.post(
        "/api/v1/auth/register/",
        {
            "email": "maria.lopez@example.com",
            "password": "MariaLopez2026!",
            "name": "Otra Persona",
        },
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert by_email.status_code == 400
    assert "password" in by_email.json()["error"]["fields"]


def test_avatar_is_stored_as_local_data_url_and_rejects_external_url(csrf_client, fetch_csrf):
    import base64

    csrf_token = fetch_csrf(csrf_client)
    register = csrf_client.post(
        "/api/v1/auth/register/",
        {
            "email": "avatar@example.com",
            "password": PASSWORD,
            "name": "Avatar",
        },
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert register.status_code == 201
    csrf_token = register.json()["csrf_token"]
    png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 32).decode("ascii")
    data_url = f"data:image/png;base64,{png}"

    saved = csrf_client.patch(
        "/api/v1/auth/me/",
        {"name": "Avatar Local", "avatar_url": data_url},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert saved.status_code == 200
    assert saved.json()["user"]["avatar_url"] == data_url
    assert User.objects.get(email="avatar@example.com").avatar_url == data_url

    external = csrf_client.patch(
        "/api/v1/auth/me/",
        {"avatar_url": "https://example.com/avatar.png"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert external.status_code == 400
    assert "imagen local" in external.json()["error"]["message"]

    invalid = csrf_client.patch(
        "/api/v1/auth/me/",
        {"avatar_url": "data:image/png;base64,bm90LWEtcG5n"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert invalid.status_code == 400

    cleared = csrf_client.patch(
        "/api/v1/auth/me/",
        {"avatar_url": ""},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert cleared.status_code == 200
    assert cleared.json()["user"]["avatar_url"] == ""


def test_password_change_requires_current_password_and_updates_login(csrf_client, fetch_csrf):
    csrf_token = fetch_csrf(csrf_client)
    register = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "change-pass@example.com", "password": PASSWORD, "name": "Cambio"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert register.status_code == 201
    csrf_token = register.json()["csrf_token"]

    wrong = csrf_client.post(
        "/api/v1/auth/password-change/",
        {"current_password": "Incorrecta#123", "new_password": "NuevaClave#2026"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert wrong.status_code == 400
    assert "current_password" in wrong.json()["error"]["fields"]

    similar = csrf_client.post(
        "/api/v1/auth/password-change/",
        {"current_password": PASSWORD, "new_password": "cambio2026"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert similar.status_code == 400

    changed = csrf_client.post(
        "/api/v1/auth/password-change/",
        {"current_password": PASSWORD, "new_password": "NuevaClave#2026"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert changed.status_code == 200
    user = User.objects.get(email="change-pass@example.com")
    assert user.check_password("NuevaClave#2026")
    assert csrf_client.get("/api/v1/auth/me/").status_code == 200


def test_email_change_sends_token_and_confirms_new_address(
    csrf_client, fetch_csrf, settings, mailoutbox
):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    csrf_token = fetch_csrf(csrf_client)
    register = csrf_client.post(
        "/api/v1/auth/register/",
        {"email": "old-email@example.com", "password": PASSWORD, "name": "Correo"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert register.status_code == 201
    csrf_token = register.json()["csrf_token"]

    wrong_password = csrf_client.post(
        "/api/v1/auth/email-change/",
        {"new_email": "new-email@example.com", "password": "Incorrecta#123"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert wrong_password.status_code == 400
    assert "password" in wrong_password.json()["error"]["fields"]

    requested = csrf_client.post(
        "/api/v1/auth/email-change/",
        {"new_email": "new-email@example.com", "password": PASSWORD},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert requested.status_code == 200
    assert mailoutbox
    body = mailoutbox[-1].body
    assert "/confirm-email/" in body
    token = body.split("/confirm-email/", 1)[1].split("/", 1)[0]

    invalid = csrf_client.post(
        "/api/v1/auth/email-change/confirm/",
        {"token": "token-invalido"},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert invalid.status_code == 400

    confirmed = csrf_client.post(
        "/api/v1/auth/email-change/confirm/",
        {"token": token},
        format="json",
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["user"]["email"] == "new-email@example.com"
    assert User.objects.filter(email="new-email@example.com").exists()
    assert not User.objects.filter(email="old-email@example.com").exists()
