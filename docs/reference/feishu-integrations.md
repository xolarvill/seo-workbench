# Feishu / Lark direct integration

SEO Workbench supports lightweight project-scoped Feishu (China `open.feishu.cn`) and Lark (International `open.larksuite.com`) Open API app credentials (`app_id` + `app_secret`) and session (`oc_...` / `ou_...`) binding for direct notifications.

> [!NOTE]
> Feishu Base asset-library workflows (`content asset-candidates`, `download-assets`, `review-push`) continue to use configured `lark-cli` profiles via [asset-library.md](asset-library.md) and `seo_workbench/feishu_gateway.py`.

## Setup

1. Create a custom internal app in [Feishu Open Platform](https://open.feishu.cn/app) or [Lark Developer Console](https://open.larksuite.com/app).
2. Enable **Bot** capability, add scopes `im:message:send_as_bot` (required to send messages) and `im:chat:readonly` (optional, to auto-list group chats), and publish an app version.
3. Configure via **Connections → Optional → Feishu / Lark** or CLI:

```bash
printf '%s\n' "$FEISHU_APP_SECRET" | ./seo --project example-store feishu auth \
  --app-id cli_a123456789abcdef --app-secret-stdin --domain feishu --json
./seo --project example-store feishu chats --json
./seo --project example-store feishu bind --chat-id oc_123456789abcdef --name "SEO Review" --json
./seo --project example-store feishu test-message --json
```

If the app lacks `im:chat:readonly`, `chats` returns an empty list with a clear warning while credential authentication still succeeds; you can paste an `oc_...` group chat ID or `ou_...` user open ID directly (`receive_id_type` is inferred automatically).

## Report notification bridge

When a project has direct Feishu credentials + bound session configured (`status=ready`), `send_report_via_feishu_gateway(...)` dispatches directly through `seo_workbench.feishu.send_post` whenever `profile="project"` (or `profile=""` with no explicit `config_path`), while legacy named `lark-cli` profiles continue using `feishu_gateway.send_role_post` unchanged.

## Security rules

- Credentials are saved at `projects/<id>/.runtime/integrations/feishu.json` with mode `0600` (directories `0700`); symlinks are rejected.
- `app_secret` is write-only and never returned by API or CLI status outputs; in-memory `tenant_access_token` values are scrubbed from error messages and never persisted.
- Only fixed official domains (`open.feishu.cn` / `open.larksuite.com`) are accepted; HTTP mutation routes enforce loopback origin and an 8 KB payload limit.
- Existing group `oc_...` bindings are preserved across `app_secret` rotations.

## Related references

- [Local UI surface](ui-local-surface.md)
- [Asset library and Feishu Base](asset-library.md)

---

## `lark-cli` gateway profiles, review push & report notifications

Workbench also invokes a configured local `lark-cli` through `seo_workbench/feishu_gateway.py` for four scoped workflows: reading project asset-library Base records and attachments, pushing editorial review threads, generating review reply digests, and dispatching report notifications. Legacy `content import-feishu` / `import-hexcal` workbook import chains are retired. See [asset-library.md](asset-library.md) for Base binding and image workflows.

### Private `profiles.json`

`./seo` loads gateway profiles from ignored `.runtime/profiles.json` (`0600`), or via `--config` / `SEO_WORKBENCH_FEISHU_CONFIG`. Commands requiring a gateway profile expect an explicit `--profile` (no implicit default fallback):

- `lark_cli_profile`: existing `lark-cli` profile managed via `lark-cli auth`.
- `identity`: `bot` or `user` (asset Base reads run under this bound identity).
- `recipients`: `chat_id` (`oc_...`) or `open_id` (`ou_...`).
- `roles`: role-name mapping such as `seo_review` -> target recipient key.

Example structure (placeholders only, kept untracked under `.runtime/profiles.json`):

```json
{
  "profiles": {
    "blog-profile": {
      "lark_cli_profile": "my-lark-cli-profile",
      "identity": "bot",
      "recipients": {
        "seo_review_group": { "kind": "chat", "chat_id": "oc_xxx" },
        "seo_owner": { "kind": "user", "open_id": "ou_xxx" }
      },
      "roles": {
        "seo_review": { "recipient": "seo_review_group" },
        "seo_owner": { "recipient": "seo_owner" }
      }
    }
  }
}
```

Report notifications and review pushes send as `bot` (`--as bot`); verify bot chat membership before live sends (`--dry-run` checks request shape only):

```bash
lark-cli --profile my-lark-cli-profile auth status
lark-cli --profile my-lark-cli-profile im +chat-list --as bot --format json
```

### Report notifications & review workflows

```bash
./seo --project example-store content notify-report content/reports/20260810-daily.md \
  --role seo_review --title "Daily SEO report" --profile blog-profile --confirm --json
./seo --project example-store content review-push item-001 \
  --role seo_review --profile blog-profile --confirm --json
./seo --project example-store content review-digest --profile blog-profile --json
./seo --project example-store content status item-001 approved --note "human approved" --json
```

- `content notify-report`: keeps `report_path` inside the project directory, formats heading/bullets (up to 40 lines), requires `--confirm` and a returned `message_id`, and records audits under `projects/<id>/audits/runs/<UTC>-feishu-notification.json` (`0600`). Reused by `tech-audit run --notify-role ...` and `content index-status --notify-role ...`.
- `content review-push`: pushes items in `review` status lacking `review_thread_id` (idempotency key `content-review-<item_id>`).
- `content review-digest`: read-only thread reply summary into `content/reports/` and `.runtime/feishu/review-digests/` (returns `collection_status: no_candidates` if empty; never auto-changes item status).
- **Boundaries & checks**: Always require `--confirm` on sends; missing profile/role/`message_id` fails cleanly without recording success; on `91403` asset errors follow [asset-library.md](asset-library.md) rather than switching identities. Verify gateway contracts offline via `python -m pytest tests/test_feishu_gateway.py tests/test_feishu_notify.py tests/test_content_review_push.py tests/test_content_review_digest.py -q`.
