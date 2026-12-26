# InsureFlow

Lead follow-up, premium tracking and WhatsApp reminders for Indian insurance agents.
React (Vite) + Python (FastAPI) + PostgreSQL.

## Features
- **Today**: follow-ups due, late and upcoming premiums with ₹ totals, collections this month, birthdays
- **Leads**: stages from New to Won/Lost, next follow-up date, call/meeting/note timeline, convert to client
- **Clients and policies**: monthly, quarterly, half-yearly, yearly or single premium; grace dates;
  marking a premium paid creates the next one
- **WhatsApp**: one-tap messages from editable templates (English and Hindi), with a message log
- Each agent sees only their own data (Postgres row level security)

## Setup
You need PostgreSQL 15+, Python 3.10+ and Node 20.19+.

### 1. Database
`database/schema.sql` works on an empty database or on one that already has the InsureFlow tables.
**If you already have the tables**, back up first (`pg_dump -Fc yourdb -f before.dump`), skip the
`create database` line and use your database's name in place of `insureflow`. The script keeps your
rows, but it recreates foreign keys and access rules on these tables, lowercases emails and
status-type values, and writes Indian mobile numbers as +91XXXXXXXXXX. If an existing account
cannot sign in, set its password with `reset_password.py`.

In a terminal (on Windows, if `psql` is not found, use pgAdmin: create a database named
`insureflow`, open its Query Tool, run `database/schema.sql`, then run the `alter role` line).

    psql -U postgres -c "create database insureflow"
    psql -U postgres -d insureflow -v ON_ERROR_STOP=1 -f database/schema.sql
    psql -U postgres -d insureflow -c "alter role insureflow_app with login password 'choose-a-strong-password'"

### 2. Backend
    cd backend
    python -m venv .venv
    source .venv/bin/activate          # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    cp .env.example .env               # Windows: copy .env.example .env
    uvicorn app.main:app --reload --port 8000

In `.env`, set `DATABASE_URL` (with the password from step 1) and `JWT_SECRET`.
If the password contains `@ : / #` or `%`, percent-encode it in the URL or pick one without them.
The backend refuses to start if you connect as `postgres`, because that would let agents' data mix.

### 3. Frontend (second terminal)
    cd frontend
    npm install
    cp .env.example .env               # backend address
    npm run dev

Open http://localhost:5173 and create your agent account.

## WhatsApp
**Click-to-chat (default, no setup).** The app fills in the message and opens WhatsApp on the agent's
phone or WhatsApp Web. The agent presses Send. The log shows "Opened in WhatsApp" because the app
cannot know whether Send was pressed.

**WhatsApp Business Cloud API (optional).** Sends from a business number without opening WhatsApp.
1. Set up WhatsApp in a Meta developer app and get a permanent token and Phone Number ID.
2. Get your message templates approved in WhatsApp Manager.
3. Fill the `WHATSAPP_*` values in `backend/.env`, including the logins allowed to send.
4. In the app (Messages), add the approved template name, language and variable order to a template.
5. Tick "Has agreed to receive WhatsApp messages" on the person.

Notes: Meta charges for template messages. "Accepted" means Meta took the request, not that it was
delivered (delivery status needs a webhook, not included). There is one business number per server.
The app's copy of a template's wording should match the approved one, since Meta sends its own.

## Check before real use
- Grace days default to 15 (monthly), 30 (other modes) and 0 (motor). Confirm against each policy;
  ULIPs and other products can differ.
- A premium's GST and amount are whatever you enter. Update the amount when it changes at renewal.
- For motor and yearly health covers, update the policy number (add a new policy) if the insurer issues one.
- You are storing personal data: get consent and review your duties under the DPDP Act.

## Accounts and backups
- Passwords are stored hashed. Five wrong attempts lock an email for 15 minutes.
- There is no "forgot password" email. Set `ADMIN_DATABASE_URL` in `backend/.env` and run
  `python reset_password.py agent@example.com`. Keep that setting off the live server.
- Sign-up is open by default. Set `ALLOW_SIGNUP=false` after your agents have registered.
- Nothing backs up the database for you. Schedule a daily `pg_dump -Fc insureflow -f backup.dump`
  as the postgres user, and keep copies on another machine.

## Deploying
Frontend: `npm run build`, host `dist/` on Vercel or Netlify (send all paths to `index.html`).
Backend: any Python host, started with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
Use HTTPS for both, and do not expose the PostgreSQL port to the internet.
Set `FRONTEND_ORIGIN` to the live frontend address and `VITE_API_URL` to the live backend address.

## Tests
    cd backend && pip install pytest && pytest

## Not included yet
Automatic scheduled reminders, Excel/CSV import of an existing book, delivery receipts,
team or branch hierarchy, document uploads.
