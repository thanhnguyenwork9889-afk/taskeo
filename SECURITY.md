# Security policy

## Reporting a vulnerability

If you find a security issue in Zest Desk, **please do not open a public issue**. Use *Security → Report a vulnerability* (GitHub private vulnerability reporting) on the repository page, and include the steps to reproduce and the affected version or commit.

## What we care about

Leaked Google tokens or encryption keys, access across users (reading or writing someone else's data), authentication bypass, CSRF, and similar issues. How the app protects tokens and data is described in the [Security section of the README](README.md#security).

## If you self-host

You are responsible for your own `TOKEN_ENCRYPTION_KEY`, `AUTH_SECRET`, database connection strings and OAuth client. Never commit them (`.gitignore` already covers the `.env` files), and [rotate the encryption key](README.md#rotating-the-encryption-key) if you suspect it has leaked.
