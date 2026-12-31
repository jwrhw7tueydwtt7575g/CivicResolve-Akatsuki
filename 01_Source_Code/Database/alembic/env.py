import asyncio

from alembic import context

from services.api.app.db import Base, engine


def run(connection):
    is_sqlite = connection.dialect.name == "sqlite"
    if is_sqlite:
        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        connection.commit()
    context.configure(connection=connection, target_metadata=Base.metadata)
    try:
        with context.begin_transaction():
            context.run_migrations()
    finally:
        if is_sqlite:
            connection.exec_driver_sql("PRAGMA foreign_keys=ON")
            issues = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
            connection.commit()
            if issues:
                raise RuntimeError(f"foreign key check failed: {issues[:5]}")


async def main():
    async with engine.connect() as connection:
        await connection.run_sync(run)
    await engine.dispose()


asyncio.run(main())
