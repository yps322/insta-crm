from datetime import date, timedelta
from urllib.parse import quote

import httpx

from . import config

http = httpx.Client(timeout=20)


def rupees(amount) -> str:
    """Indian digit grouping: 1234567.5 -> ₹12,34,567.50"""
    whole, frac = f"{float(amount):.2f}".split(".")
    head, tail = whole[:-3], whole[-3:]
    groups = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    if head:
        groups.insert(0, head)
    return "₹" + ",".join(groups + [tail]) + ("" if frac == "00" else "." + frac)


def dmy(d) -> str:
    return date.fromisoformat(str(d)).strftime("%d-%m-%Y")


def values_for(person: dict, profile: dict, premium: dict | None) -> dict:
    v = {"name": person["name"], "agent_name": profile.get("full_name") or "your advisor",
         "agent_phone": profile.get("phone") or ""}
    if premium:
        p = premium["policies"]
        v |= {"policy_number": p["policy_number"], "insurer": p["insurer"], "plan": p["plan_name"],
              "amount": rupees(premium["amount"]), "due_date": dmy(premium["due_date"]),
              "grace_date": dmy(premium["due_date"] + timedelta(days=p["grace_days"]))}
    return v


def render(template: str, values: dict) -> str:
    # plain replacement: unknown placeholders stay visible so the agent can fix them
    for key, value in values.items():
        template = template.replace("{" + key + "}", str(value))
    return template.strip()


def link(phone: str, body: str) -> str:
    return f"https://wa.me/{phone.lstrip('+')}?text={quote(body)}"


def send_template(phone: str, name: str, language: str, params: list[str]):
    """Returns (message_id, error). Success means Meta accepted it, not that it was delivered."""
    template = {"name": name, "language": {"code": language}}
    if params:
        template["components"] = [{"type": "body",
                                   "parameters": [{"type": "text", "text": p} for p in params]}]
    try:
        r = http.post(
            f"https://graph.facebook.com/{config.WA_VERSION}/{config.WA_PHONE_ID}/messages",
            headers={"Authorization": f"Bearer {config.WA_TOKEN}"},
            json={"messaging_product": "whatsapp", "to": phone.lstrip("+"),
                  "type": "template", "template": template})
        data = r.json()
    except Exception as exc:  # network or non-JSON reply
        return None, f"Could not reach WhatsApp: {exc}"
    if r.is_error:
        return None, data.get("error", {}).get("message", "WhatsApp rejected the message")
    return data["messages"][0]["id"], None
