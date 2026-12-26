"""PostgreSQL access. Every transaction is tagged with the agent's id, so row level security applies."""
from contextlib import contextmanager

from fastapi import HTTPException
from psycopg import errors, sql
from psycopg.rows import dict_row
from psycopg.types.numeric import FloatLoader
from psycopg_pool import ConnectionPool

from . import config


def _configure(conn):
    conn.adapters.register_loader("numeric", FloatLoader)  # money as JSON numbers


pool = ConnectionPool(config.DATABASE_URL, open=False, configure=_configure,
                      check=ConnectionPool.check_connection, kwargs={"row_factory": dict_row})


class Tx:
    """Queries inside one transaction. Table and column names only ever come from our own code."""

    def __init__(self, conn):
        self.conn = conn

    def all(self, query, params=None) -> list[dict]:
        return self.conn.execute(query, params).fetchall()

    def one(self, query, params=None) -> dict:
        row = self.conn.execute(query, params).fetchone()
        if row is None:
            raise HTTPException(404, "Not found")
        return row

    def get(self, table: str, row_id) -> dict:
        return self.one(sql.SQL("select * from {} where id = %s").format(sql.Identifier(table)), [row_id])

    def insert(self, table: str, data: dict) -> dict:
        query = sql.SQL("insert into {} ({}) values ({}) returning *").format(
            sql.Identifier(table), sql.SQL(", ").join(map(sql.Identifier, data)),
            sql.SQL(", ").join(sql.Placeholder() * len(data)))
        return self.one(query, list(data.values()))

    def update(self, table: str, row_id, data: dict) -> dict:
        query = sql.SQL("update {} set {} where id = %s returning *").format(
            sql.Identifier(table),
            sql.SQL(", ").join(sql.SQL("{} = %s").format(sql.Identifier(k)) for k in data))
        return self.one(query, [*data.values(), row_id])

    def delete(self, table: str, row_id):
        self.one(sql.SQL("delete from {} where id = %s returning id").format(sql.Identifier(table)), [row_id])


@contextmanager
def transaction(agent_id: str | None = None):
    try:
        with pool.connection() as conn, conn.transaction():
            # local to this transaction, so a pooled connection never carries one agent into another
            conn.execute("select set_config('app.agent_id', %s, true)", [agent_id or ""])
            yield Tx(conn)
    except errors.UniqueViolation:
        raise HTTPException(409, "This record already exists")
    except errors.RaiseException as e:
        raise HTTPException(400, e.diag.message_primary)
    except (errors.CheckViolation, errors.ForeignKeyViolation, errors.NotNullViolation):
        raise HTTPException(422, "Some details are not valid")


def check_role():
    """Refuse to run with a login that would skip row level security."""
    with transaction() as t:
        risky = t.one("""select exists (
              select 1 from pg_roles r where pg_has_role(current_user, r.oid, 'member')
                 and (r.rolsuper or r.rolbypassrls)
              union all
              select 1 from pg_tables where schemaname = 'public' and tablename = 'leads'
                 and pg_has_role(current_user, tableowner, 'member')) as risky""")["risky"]
    if risky:
        raise RuntimeError("DATABASE_URL must use the insureflow_app login, not a superuser or table owner")
