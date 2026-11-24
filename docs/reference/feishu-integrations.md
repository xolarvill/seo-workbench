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
