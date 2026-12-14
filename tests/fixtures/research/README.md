# Research checks

Run `npm test` with Node and Python. The suite checks the current registry separately from the reports that predate it.

- `gap` is the 97-lead scope and 193-source registry used in the October 25 gap report after its final update. Earlier October screens also compare their findings with this checkpoint.
- `wawa` is the earlier scope used by the Wawa and Labac screens.
- `denominator` is the November 2 revision of the October 31 profile. Its fish evidence totals and list of unreviewed waters were reconciled to the pinned scope on December 15.

The exact commits, original line endings and digests are in checkpoints.json. Only the decompressed bytes are hashed. Never regenerate a dated snapshot from the latest registry.

## GBIF

The December 15 recheck records response hashes, selected fields and Balayan occurrence IDs. Dataset contacts and unrelated payload fields are omitted. The Naturalis RDF matches the original digest. The other responses corroborate fields and identities but do not reproduce the October bytes.

When the original raw files are available in data/research/philippines/raw, the tests also verify their hashes. For a strict archive audit in PowerShell, set `$env:BANGWIT_REQUIRE_RAW = "1"` before running the two GBIF tests. This mode fails on a missing October file. Remove the variable after the audit.
