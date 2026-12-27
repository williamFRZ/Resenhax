#!/usr/bin/env bash
set -euo pipefail
umask 077

backup_dir=$(mktemp -d)
trap 'rm -f -- "$backup_dir/brasa.sqlite"; rmdir -- "$backup_dir"' EXIT

# SQLite's online backup includes committed data in the WAL without stopping the app.
docker compose -f compose.yaml -f deploy/compose.wireguard.yaml exec -T app \
  node --input-type=module -e '
  import { DatabaseSync, backup } from "node:sqlite";
  import { mkdtemp, rm } from "node:fs/promises";
  import { join } from "node:path";
  import { tmpdir } from "node:os";

  const dir = await mkdtemp(join(tmpdir(), "resenhax-backup-"));
  const file = join(dir, "brasa.sqlite");
  try {
    const source = new DatabaseSync("/data/brasa.sqlite", {readOnly: true});
    try { await backup(source, file); } finally { source.close(); }
    const copy = new DatabaseSync(file, {readOnly: true});
    try {
      if (copy.prepare("PRAGMA quick_check").get().quick_check !== "ok")
        throw new Error("A cópia do SQLite não passou na verificação.");
    } finally { copy.close(); }
    const { createReadStream } = await import("node:fs");
    const { pipeline } = await import("node:stream/promises");
    await pipeline(createReadStream(file), process.stdout);
  } finally { await rm(file, {force: true}); await rm(dir, {recursive: true}); }
' > "$backup_dir/brasa.sqlite"

test -s "$backup_dir/brasa.sqlite"
restic backup --tag resenhax-db --stdin --stdin-filename brasa.sqlite < "$backup_dir/brasa.sqlite"
