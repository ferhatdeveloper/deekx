Deekx Engine sidecar placement
==============================

Put the Deekx Engine binary in this directory:

  deekx-engine.exe   (Windows)
  deekx-engine       (Linux / macOS)

Path (repo-relative):
  src-tauri/resources/rustdesk/deekx-engine[.exe]

How to obtain the binary
  - Build from vendor/deekx-engine (see vendor/deekx-engine/README.md)
  - Or download a GitHub Actions artifact:
      ./scripts/fetch-engine-artifact.sh --run-id <id>
  - Or copy manually / via DEEKX_ENGINE_SRC (package:windows)

Deekx launches it as a sidecar. Do not commit the binary to git.

AGPL
  Upstream: https://github.com/rustdesk/rustdesk (AGPL-3.0)
  Fork / source: vendor/deekx-engine/  (+ LICENSE)
  Docs: docs/DEEKX_ENGINE.md

User-facing name is Deekx (no RustDesk in UI).

Legacy filename rustdesk.exe is still accepted by the resolver for
compatibility; prefer deekx-engine[.exe].
