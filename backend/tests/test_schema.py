import pytest
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


def test_openapi_schema_exposes_stage_two_endpoints(api_client):
    response = api_client.get(
        "/api/v1/schema/",
        HTTP_ACCEPT="application/json",
    )

    assert response.status_code == 200
    schema = response.json()
    assert schema["info"]["title"] == "Coope Docs API"
    paths = schema["paths"]
    expected_paths = {
        "/api/v1/auth/csrf/",
        "/api/v1/auth/register/",
        "/api/v1/auth/login/",
        "/api/v1/auth/logout/",
        "/api/v1/auth/me/",
        "/api/v1/workspaces/",
        "/api/v1/workspaces/{workspace_id}/",
        "/api/v1/workspaces/{workspace_id}/members/",
        "/api/v1/workspaces/{workspace_id}/members/{user_id}/",
    }
    assert expected_paths <= set(paths)
    assert "post" in paths["/api/v1/auth/register/"]
    assert "get" in paths["/api/v1/auth/me/"]
    assert "patch" in paths["/api/v1/workspaces/{workspace_id}/members/{user_id}/"]
    assert "delete" in paths["/api/v1/workspaces/{workspace_id}/members/{user_id}/"]


def test_docs_page_is_available():
    client = APIClient()

    response = client.get("/api/v1/docs/")

    assert response.status_code == 200
    assert "text/html" in response["Content-Type"]
