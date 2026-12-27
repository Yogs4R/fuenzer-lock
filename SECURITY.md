# Security policy

Fuenzer Lock is a testnet demo. No third party has audited it, so don't use it
with real money.

## Report a vulnerability

Don't open a public issue. Use the repository's **Security** tab and choose
[**Report a vulnerability**](https://github.com/Yogs4R/fuenzer-lock/security/advisories/new).
Only the maintainer can read the report.

Please include:

- What an attacker can do, and what they need to control
- The part it affects: library, command line tool, demo contracts or website
- Steps or a test that shows it, on testnet or in a local test
- The commit or version you used

Never include a real secret key.

## Supported versions

Only the latest version on `main` gets fixes.

## Known limits

These are documented and not new findings:

- Money already inside the other contract is still at risk.
- A swap that is undone before the payment goes unnoticed.
- Contracts behind the other contract need their own approval.

See [all limits](README.md#limits) and the
[security review](docs/SECURITY-REVIEW.md). A way around `check` that is not on
those lists is what we want to hear about most.

The contracts `strategy-evil`, `vault-plain` and `demo-factory` are unsafe on
purpose. They exist for the demo.
