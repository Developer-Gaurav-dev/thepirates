# Security policy

## Reporting a vulnerability

Please do not publish exploit details, credentials, personal data, or proof-of-concept attacks in a public issue.

Use GitHub's **Report a vulnerability** flow for this repository (Security tab) so the maintainers can investigate privately. Include:
- The affected URL, API route, branch, and commit if known.
- A concise description of the security impact.
- Reproduction steps using only accounts and data you are authorized to test.
- Relevant request/response evidence with cookies, tokens, passwords, and personal data removed.

Do not test against other users' accounts, attempt denial of service, or access data beyond the minimum needed to demonstrate an issue.

## Scope and safe testing

Authorized testing is limited to the Grand Line application and its explicitly configured preview environments. Production testing must be low-volume and must not modify, delete, or export real user data. Prefer synthetic accounts and synthetic records.

## Security controls

- Authentication and role checks are enforced by server-side API handlers.
- Session cookies are HttpOnly, Secure, and SameSite=Strict.
- Database access is performed server-side with the service-role key; that key must never be exposed to browser code or committed.
- Account and profile records are scoped by authenticated user IDs in server-side queries.
- Login and profile-unlock attempts use shared server-side throttling.
- Production changes must be reviewed through a pull request and CI checks.

## Known limitations

Security headers are configured in `vercel.json`. A restrictive Content Security Policy is intentionally not enabled yet because the application uses external catalogue artwork and third-party playback frames; inventory and test those origins, then deploy a policy in report-only mode before enforcement.

The current content restrictions are application-level catalogue filters. They do not make public metadata or third-party playback URLs secret.
