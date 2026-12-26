import re
from contextlib import asynccontextmanager
from datetime import timedelta
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from . import auth, config, whatsapp
from .auth import Agent, current_agent
from .db import Tx, check_role, pool, transaction
from .schemas import (Activity, Client, Lead, MessageTarget, Payment, Policy, PolicyEdit,
                      Profile, Send, Template)


@asynccontextmanager
async def lifespan(_app):
    if len(config.JWT_SECRET) < 32:
        raise RuntimeError("Set JWT_SECRET in .env to at least 32 random characters")
    pool.open(wait=True, timeout=15)
    check_role()
    yield
    pool.close()


app = FastAPI(title="InsureFlow API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=[config.FRONTEND_ORIGIN],
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(auth.router)

OPEN_STAGES = ["new", "contacted", "meeting", "proposal", "documents"]

# each premium carries its policy, and the policy carries its client
PREMIUM_QUERY = """
    select p.*, to_jsonb(po) || jsonb_build_object('clients', jsonb_build_object(
             'id', c.id, 'name', c.name, 'phone', c.phone, 'whatsapp_opt_in', c.whatsapp_opt_in)) as policies
      from premiums p
      join policies po on po.id = p.policy_id
      join clients c on c.id = po.client_id
"""


def search(q: str) -> tuple[str, list]:
    q = re.sub(r"[^\w\s+\u0900-\u097F]", "", q).strip()
    return ("(name ilike %s or phone ilike %s)", [f"%{q}%"] * 2) if q else ("true", [])


def with_state(premium: dict) -> dict:
    due = premium["due_date"]
    grace_end = due + timedelta(days=premium["policies"]["grace_days"])
    today = config.today()
    state = ("paid" if premium["status"] == "paid" else "overdue" if today > grace_end
             else "grace" if today > due else "today" if today == due else "upcoming")
    return {**premium, "state": state, "days_left": (due - today).days, "grace_end": grace_end}


def pending_premiums(t: Tx, until) -> list[dict]:
    rows = t.all(PREMIUM_QUERY + """ where p.status = 'pending' and p.due_date <= %s
                 and po.status in ('active', 'lapsed') order by p.due_date, p.id""", [until])
    return [with_state(r) for r in rows]


def profile_of(t: Tx, agent: Agent) -> dict:
    return t.one("select full_name, phone from profiles where id = %s", [agent.id])


def cloud_enabled(agent: Agent) -> bool:
    return bool(config.WA_TOKEN and config.WA_PHONE_ID and agent.email in config.WA_ALLOWED)


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/me")
def me(agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return {**profile_of(t, agent), "email": agent.email, "cloud_api": cloud_enabled(agent)}


@app.patch("/api/me")
def update_me(body: Profile, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.one("update profiles set full_name = %s, phone = %s where id = %s returning full_name, phone",
                     [body.full_name, body.phone or "", agent.id])


@app.get("/api/dashboard")
def dashboard(agent: Agent = Depends(current_agent)):
    today = config.today()
    with transaction(agent.id) as t:
        leads = t.all("select id, name, phone, stage, next_followup, product from leads order by next_followup, id")
        premiums = pending_premiums(t, today + timedelta(days=30))
        collected = t.one("""select coalesce(sum(amount), 0) as total from premiums
                             where status = 'paid' and paid_on >= %s""", [today.replace(day=1)])["total"]
        clients = t.all("select id, name, phone, date_of_birth from clients where date_of_birth is not null")
    week = {(today + timedelta(days=i)).strftime("%m-%d") for i in range(7)}
    stages = {s: 0 for s in [*OPEN_STAGES, "won", "lost"]}
    for lead in leads:
        stages[lead["stage"]] += 1
    late = [p for p in premiums if p["state"] in ("grace", "overdue")]
    upcoming = [p for p in premiums if p["state"] in ("today", "upcoming")]
    return {
        "today": today,
        "stages": stages,
        "followups": [l for l in leads if l["next_followup"] and l["next_followup"] <= today
                      and l["stage"] not in ("won", "lost")],
        "late": late,
        "upcoming": upcoming,
        "late_amount": sum(p["amount"] for p in late),
        "upcoming_amount": sum(p["amount"] for p in upcoming),
        "collected_this_month": collected,
        "birthdays": [c for c in clients if c["date_of_birth"].strftime("%m-%d") in week],
    }


# ---------- leads ----------
@app.get("/api/leads")
def list_leads(q: str = "", stage: str = "", agent: Agent = Depends(current_agent)):
    where, params = search(q)
    if stage:
        where += " and stage = any(%s)"
        params.append(OPEN_STAGES if stage == "open" else [stage])
    with transaction(agent.id) as t:
        return t.all(f"select * from leads where {where} order by next_followup nulls last, created_at desc, id",
                     params)


@app.post("/api/leads", status_code=201)
def create_lead(body: Lead, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.insert("leads", body.model_dump())


@app.get("/api/leads/{lead_id}")
def get_lead(lead_id: UUID, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        lead = t.get("leads", lead_id)
        lead["activities"] = t.all("select * from activities where lead_id = %s order by created_at desc, id",
                                   [lead_id])
        return lead


@app.put("/api/leads/{lead_id}")
def update_lead(lead_id: UUID, body: Lead, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.update("leads", lead_id, body.model_dump())


@app.delete("/api/leads/{lead_id}", status_code=204)
def delete_lead(lead_id: UUID, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        t.delete("leads", lead_id)


@app.post("/api/leads/{lead_id}/activities", status_code=201)
def add_activity(lead_id: UUID, body: Activity, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        t.get("leads", lead_id)
        row = t.insert("activities", {"lead_id": lead_id, "kind": body.kind, "body": body.body})
        if body.next_followup:
            t.update("leads", lead_id, {"next_followup": body.next_followup})
        return row


@app.post("/api/leads/{lead_id}/convert")
def convert(lead_id: UUID, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.one("select * from convert_lead(%s)", [lead_id])


# ---------- clients and policies ----------
@app.get("/api/clients")
def list_clients(q: str = "", agent: Agent = Depends(current_agent)):
    where, params = search(q)
    with transaction(agent.id) as t:
        return t.all(f"""select clients.*, coalesce(
                (select jsonb_agg(jsonb_build_object('id', p.id, 'status', p.status))
                   from policies p where p.client_id = clients.id), '[]') as policies
              from clients where {where} order by name, id""", params)


@app.post("/api/clients", status_code=201)
def create_client(body: Client, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.insert("clients", body.model_dump())


@app.get("/api/clients/{client_id}")
def get_client(client_id: UUID, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        client = t.get("clients", client_id)
        client["policies"] = t.all("select * from policies where client_id = %s order by created_at, id",
                                   [client_id])
        for policy in client["policies"]:
            policy["premiums"] = t.all("select * from premiums where policy_id = %s order by installment_no desc",
                                       [policy["id"]])
        client["messages"] = t.all("select * from messages where client_id = %s order by created_at desc, id",
                                   [client_id])
        return client


@app.put("/api/clients/{client_id}")
def update_client(client_id: UUID, body: Client, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.update("clients", client_id, body.model_dump())


@app.delete("/api/clients/{client_id}", status_code=204)
def delete_client(client_id: UUID, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        t.delete("clients", client_id)


@app.post("/api/policies", status_code=201)
def create_policy(body: Policy, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        t.get("clients", body.client_id)
        return t.insert("policies", body.model_dump())


@app.patch("/api/policies/{policy_id}")
def edit_policy(policy_id: UUID, body: PolicyEdit, agent: Agent = Depends(current_agent)):
    data = body.model_dump(exclude_none=True)
    if not data:
        raise HTTPException(422, "Nothing to change")
    with transaction(agent.id) as t:
        return t.update("policies", policy_id, data)


# ---------- premiums ----------
@app.get("/api/premiums")
def list_premiums(days: int = 30, agent: Agent = Depends(current_agent)):
    """Unpaid premiums due within `days`, including everything already overdue."""
    with transaction(agent.id) as t:
        return pending_premiums(t, config.today() + timedelta(days=max(0, min(days, 400))))


@app.post("/api/premiums/{premium_id}/pay")
def pay(premium_id: UUID, body: Payment, agent: Agent = Depends(current_agent)):
    if body.paid_on > config.today():
        raise HTTPException(422, "Payment date cannot be in the future")
    with transaction(agent.id) as t:
        return t.one("select * from pay_premium(%s, %s, %s, %s)",
                     [premium_id, body.paid_on, body.payment_mode, body.receipt_ref])


# ---------- templates and WhatsApp ----------
@app.get("/api/templates")
def list_templates(agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.all("select * from message_templates order by title, id")


@app.post("/api/templates", status_code=201)
def create_template(body: Template, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.insert("message_templates", body.model_dump())


@app.put("/api/templates/{template_id}")
def update_template(template_id: UUID, body: Template, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.update("message_templates", template_id, body.model_dump())


@app.delete("/api/templates/{template_id}", status_code=204)
def delete_template(template_id: UUID, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        t.delete("message_templates", template_id)


def resolve(target: MessageTarget, t: Tx, agent: Agent):
    """Finds the recipient on the server; the browser never supplies the phone number."""
    premium = lead_id = client_id = None
    if target.premium_id:
        premium = t.one(PREMIUM_QUERY + " where p.id = %s", [target.premium_id])
        person = premium["policies"]["clients"]
        client_id = person["id"]
    elif target.client_id:
        person = t.get("clients", target.client_id)
        client_id = person["id"]
    else:
        person = t.get("leads", target.lead_id)
        lead_id = person["id"]
    template = t.get("message_templates", target.template_id) if target.template_id else None
    values = whatsapp.values_for(person, profile_of(t, agent), premium)
    return person, template, values, lead_id, client_id


@app.post("/api/messages/preview")
def preview(body: MessageTarget, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        person, template, values, _, _ = resolve(body, t, agent)
    text = whatsapp.render(template["body"], values) if template else ""
    return {"name": person["name"], "phone": person["phone"], "body": text,
            "opted_in": person["whatsapp_opt_in"]}


@app.post("/api/messages", status_code=201)
def send(body: Send, agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        person, template, values, lead_id, client_id = resolve(body, t, agent)
    row = {"lead_id": lead_id, "client_id": client_id, "phone": person["phone"], "channel": body.channel}

    if body.channel == "link":
        if not body.body.strip():
            raise HTTPException(422, "Message is empty")
        row |= {"body": body.body, "status": "opened"}
    else:
        if not cloud_enabled(agent):
            raise HTTPException(403, "Direct sending is not enabled for your account")
        if not person["whatsapp_opt_in"]:
            raise HTTPException(422, "This person has not agreed to receive WhatsApp messages")
        if not template or not template.get("meta_template_name"):
            raise HTTPException(422, "Pick a template that has an approved Meta template name")
        keys = [k.strip() for k in (template.get("meta_params") or "").split(",") if k.strip()]
        missing = [k for k in keys if not values.get(k)]
        if missing:
            raise HTTPException(422, f"No value for: {', '.join(missing)}")
        message_id, error = whatsapp.send_template(
            person["phone"], template["meta_template_name"], template.get("meta_language") or "en",
            [str(values[k]) for k in keys])
        row |= {"body": whatsapp.render(template["body"], values), "provider_id": message_id,
                "error": error, "status": "failed" if error else "accepted"}

    # no transaction is held open while calling WhatsApp; the attempt is saved even if it failed
    with transaction(agent.id) as t:
        saved = t.insert("messages", row)
        if lead_id and saved["status"] != "failed":
            t.insert("activities", {"lead_id": lead_id, "kind": "whatsapp", "body": saved["body"]})
    if saved["status"] == "failed":
        raise HTTPException(502, saved["error"])
    return saved


@app.get("/api/messages")
def history(agent: Agent = Depends(current_agent)):
    with transaction(agent.id) as t:
        return t.all("""select m.*,
              case when c.id is not null then jsonb_build_object('name', c.name) end as clients,
              case when l.id is not null then jsonb_build_object('name', l.name) end as leads
            from messages m
            left join clients c on c.id = m.client_id
            left join leads l on l.id = m.lead_id
            order by m.created_at desc limit 100""")
