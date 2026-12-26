import pytest

from app import whatsapp
from app.schemas import normalise_phone


def test_phone_numbers():
    for raw in ("9876543210", "098765 43210", "+91 98765-43210", "919876543210"):
        assert normalise_phone(raw) == "+919876543210"
    assert normalise_phone("+971 50 123 4567") == "+971501234567"
    for bad in ("12345", "1234567890", "+91 12345"):
        with pytest.raises(ValueError):
            normalise_phone(bad)


def test_rupees():
    assert whatsapp.rupees(1234567.5) == "₹12,34,567.50"
    assert whatsapp.rupees(100000) == "₹1,00,000"
    assert whatsapp.rupees(999) == "₹999"


def test_cloud_api_payload(monkeypatch):
    seen = {}

    class Reply:
        is_error = False

        def json(self):
            return {"messages": [{"id": "wamid.1"}]}

    def fake_post(url, headers, json):
        seen.update(url=url, json=json)
        return Reply()

    monkeypatch.setattr(whatsapp.http, "post", fake_post)
    result = whatsapp.send_template("+919876543210", "premium_due", "en", ["Ravi"])
    assert result == ("wamid.1", None)
    assert seen["url"].endswith("/messages")
    assert seen["json"]["to"] == "919876543210"
    assert seen["json"]["template"]["components"][0]["parameters"][0]["text"] == "Ravi"
