import pytest

pytestmark = pytest.mark.django_db


def test_admin_panel_users_logs_config_health(make_user, login_client):
    admin = make_user(email="admin@example.com", name="Admin")
    admin.is_staff = True
    admin.save(update_fields=["is_staff"])

    other = make_user(email="user@example.com", name="User")
    client = login_client(admin)

    # users
    res = client.get("/api/v1/admin/users/?q=user")
    assert res.status_code == 200
    assert any(u["email"] == "user@example.com" for u in res.json()["results"])

    # patch user
    res2 = client.patch(
        f"/api/v1/admin/users/{other.id}/", {"isActive": False, "name": "User2"}, format="json"
    )
    assert res2.status_code == 200
    assert res2.json()["isActive"] is False
    assert res2.json()["name"] == "User2"

    # config
    cfg = client.get("/api/v1/admin/config/")
    assert cfg.status_code == 200
    save = client.patch(
        "/api/v1/admin/config/",
        {"trashRetentionDays": 45, "anonymousStatsEnabled": True, "featureFlags": {"beta": True}},
        format="json",
    )
    assert save.status_code == 200
    assert save.json()["trashRetentionDays"] == 45
    assert save.json()["featureFlags"]["beta"] is True

    # logs
    logs = client.get("/api/v1/admin/logs/?export=csv")
    assert logs.status_code == 200
    assert "text/csv" in logs["Content-Type"]

    # health
    health = client.get("/api/v1/admin/health/")
    assert health.status_code == 200
    assert "database" in health.json()


def test_admin_panel_requires_staff(make_user, login_client):
    user = make_user(email="nostaff@example.com", name="NoStaff")
    client = login_client(user)
    res = client.get("/api/v1/admin/users/")
    assert res.status_code == 403
