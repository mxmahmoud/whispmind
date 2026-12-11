# Security policy

## Reporting a vulnerability

Please report security problems **privately**, not in a public issue:

- GitHub: **Security › Report a vulnerability** on this repository (private vulnerability reporting).

Include what you found, how to reproduce it, the version or commit, and the impact you expect. You will get
an answer within a week. We fix confirmed problems as fast as we can, publish an advisory once a fixed
version is available, and credit you unless you prefer otherwise.

## Supported versions

Only the latest release and the `main` branch receive security fixes.

## Scope

In scope: the server, the web app, the desktop app, the Docker image, and this repository's CI.
Out of scope: problems that need an administrator account to exploit against itself, denial of service
by flooding a server you host, and reports from automated scanners without a demonstrated impact.

## How we protect the project

See [docs/project/SUPPLY-CHAIN.md](docs/project/SUPPLY-CHAIN.md) for the dependency and CI safeguards, and
[docs/project/UPSTREAM-WATCH.md](docs/project/UPSTREAM-WATCH.md) for how outside code is reviewed.
