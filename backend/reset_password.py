"""Usage: python reset_password.py agent@example.com   (needs ADMIN_DATABASE_URL in .env)"""
import getpass
import os
import sys

import psycopg

from app.auth import hash_password

if len(sys.argv) != 2 or not os.getenv("ADMIN_DATABASE_URL"):
    sys.exit(__doc__)
password = getpass.getpass("New password (8+ characters): ")
if len(password) < 8:
    sys.exit("Too short")
with psycopg.connect(os.environ["ADMIN_DATABASE_URL"]) as conn:
    done = conn.execute("update profiles set password_hash = %s, token_version = token_version + 1 where email = %s",
                        [hash_password(password), sys.argv[1].lower()]).rowcount
print("Password changed" if done else "No such account")
