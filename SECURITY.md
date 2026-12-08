# Security policy

## Supported versions

Only the latest release of the Bold Smart Lock integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-bold-smart-lock/security)
of this repository, then **Report a vulnerability**.

This integration opens doors: a flaw that lets someone unlock a lock, or read the
Bold tokens or client secret, is a vulnerability — please report it.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, client secrets and addresses first).

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## Scope

In scope: the code of this repository and the Docker image it publishes.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
the third-party services and APIs this integration talks to.
