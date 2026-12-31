"""Protect scored findings and credits while allowing other workflow updates."""

from alembic import op

revision = "fd720beccd14"
down_revision = "fc28ab72de01"

GUARDS = {
    "case_workflow": ("kind = 'credit'", "id = NEW.id OR key = NEW.key"),
    "repair_checks": (
        "award IS NOT NULL",
        "id = NEW.id OR digest = NEW.digest OR award = NEW.award OR "
        "(ref = NEW.ref AND episode = NEW.episode AND owner = NEW.owner)",
    ),
}


def upgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    if postgres:
        op.execute("""CREATE FUNCTION civic_credit_guard() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'append-only civic credit'; END;
        $$ LANGUAGE plpgsql""")
    for table, (condition, conflict) in GUARDS.items():
        if postgres:
            op.execute(f"""CREATE TRIGGER credit_immutable BEFORE UPDATE OR DELETE
                ON {table} FOR EACH ROW WHEN (OLD.{condition})
                EXECUTE FUNCTION civic_credit_guard()""")
            op.execute(f"""CREATE TRIGGER credit_no_truncate BEFORE TRUNCATE
                ON {table} FOR EACH STATEMENT EXECUTE FUNCTION civic_credit_guard()""")
        else:
            for action in ("UPDATE", "DELETE"):
                op.execute(f"""CREATE TRIGGER credit_{table}_{action} BEFORE {action}
                    ON {table} WHEN OLD.{condition}
                    BEGIN SELECT RAISE(ABORT,'append-only civic credit'); END""")
            op.execute(f"""CREATE TRIGGER credit_{table}_replace BEFORE INSERT ON {table}
                WHEN EXISTS (SELECT 1 FROM {table} WHERE {condition} AND ({conflict}))
                BEGIN SELECT RAISE(ABORT,'append-only civic credit'); END""")


def downgrade():
    postgres = op.get_bind().dialect.name == "postgresql"
    for table in GUARDS:
        if postgres:
            op.execute(f"DROP TRIGGER credit_immutable ON {table}")
            op.execute(f"DROP TRIGGER credit_no_truncate ON {table}")
        else:
            for action in ("UPDATE", "DELETE", "replace"):
                op.execute(f"DROP TRIGGER credit_{table}_{action}")
    if postgres:
        op.execute("DROP FUNCTION civic_credit_guard()")
