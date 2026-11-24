import { Check, ExternalLink, KeyRound, Link2, RefreshCw, Send, Trash2, Unlink } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import type { FeishuChat, FeishuIntegration, FeishuTestMessageResult } from "../../api/types";
import feishuLogo from "../../assets/brands/feishu.svg";
import { confirmAction } from "../../components/ActionButton";
import { StatusPill, statusLabel, statusTone } from "../../components/StatusPill";
import styles from "./IntegrationsPage.module.css";

function Status({ value }: { value: string }) {
  return <StatusPill value={statusLabel(value)} tone={statusTone(value, "evidence")} />;
}

function detectSessionTarget(raw: string): "chat_id" | "open_id" | null {
  const value = raw.trim();
  if (/^oc_[A-Za-z0-9_-]{4,}$/.test(value)) return "chat_id";
  if (/^ou_[A-Za-z0-9_-]{4,}$/.test(value)) return "open_id";
  return null;
}

type FeishuPanelProps = {
  projectId: string;
  feishu: FeishuIntegration;
  busy: string | null;
  onSaveCredentials: (appId: string, appSecret: string, domain: "feishu" | "lark") => Promise<boolean>;
  onVerifyConnection: () => Promise<void>;
  onLoadChats: () => Promise<{ chats: FeishuChat[]; warning: string | null; integration: FeishuIntegration }>;
  onBindChat: (chatId: string, chatName: string) => Promise<void>;
  onUnbindChat: () => Promise<void>;
  onSendTest: () => Promise<FeishuTestMessageResult>;
  onDeleteCredentials: () => Promise<void>;
  onBusyChange: (value: string | null) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
};

export function FeishuPanel({
  projectId,
  feishu,
  busy,
  onSaveCredentials,
  onVerifyConnection,
  onLoadChats,
  onBindChat,
  onUnbindChat,
  onSendTest,
  onDeleteCredentials,
  onBusyChange,
  onError,
  onNotice,
}: FeishuPanelProps) {
  const [appId, setAppId] = useState(feishu.app_id || "");
  const [appSecret, setAppSecret] = useState("");
  const [domain, setDomain] = useState<"feishu" | "lark">(feishu.domain || "feishu");
  const [chats, setChats] = useState<FeishuChat[]>([]);
  const [chatsWarning, setChatsWarning] = useState<string | null>(feishu.chats_warning);
  const [chatId, setChatId] = useState(feishu.chat_id || "");
  const [chatName, setChatName] = useState(feishu.chat_name || "");
  const [testResult, setTestResult] = useState<FeishuTestMessageResult | null>(null);
  const autoLoadedFor = useRef<string>("");
  const loadChatsRef = useRef(onLoadChats);
  loadChatsRef.current = onLoadChats;

  useEffect(() => {
    setAppSecret("");
    setTestResult(null);
    setChats([]);
    autoLoadedFor.current = "";
  }, [projectId]);

  useEffect(() => {
    if (feishu.app_id) setAppId(feishu.app_id);
    if (feishu.domain) setDomain(feishu.domain);
    setChatId(feishu.chat_id || "");
    setChatName(feishu.chat_name || "");
    setChatsWarning(feishu.chats_warning);
  }, [feishu.app_id, feishu.domain, feishu.chat_id, feishu.chat_name, feishu.chats_warning]);

  useEffect(() => {
    if (!feishu.configured || !feishu.app_id) return;
    const key = `${projectId}:${feishu.app_id}:${feishu.domain}`;
    if (autoLoadedFor.current === key) return;
    autoLoadedFor.current = key;
    let active = true;
    void loadChatsRef.current()
      .then((res) => {
        if (!active) return;
        setChats(res.chats);
        setChatsWarning(res.warning);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId, feishu.configured, feishu.app_id, feishu.domain]);

  async function submitCredentials(event: FormEvent) {
    event.preventDefault();
    if (!appId.trim() || !appSecret.trim()) return;
    setTestResult(null);
    const saved = await onSaveCredentials(appId.trim(), appSecret, domain);
    setAppSecret("");
    if (saved) {
      autoLoadedFor.current = "";
    }
  }

  async function refreshChats() {
    onBusyChange("feishu-chats");
    onError(null);
    onNotice(null);
    try {
      const result = await onLoadChats();
      setChats(result.chats);
      setChatsWarning(result.warning);
      onNotice(
        result.chats.length
          ? `Found ${result.chats.length} Feishu group chat${result.chats.length === 1 ? "" : "s"}.`
          : "No bot group chats returned.",
      );
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not load Feishu chats.");
    } finally {
      onBusyChange(null);
    }
  }

  async function sendTest() {
    onBusyChange("feishu-test");
    onError(null);
    onNotice(null);
    setTestResult(null);
    try {
      const result = await onSendTest();
      setTestResult(result);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Feishu test message failed.");
    } finally {
      onBusyChange(null);
    }
  }

  const trimmedAppId = appId.trim();
  const invalidAppIdPrefix = trimmedAppId.length > 0 && !trimmedAppId.startsWith("cli_");
  const targetType = detectSessionTarget(chatId);
  const selectedFromDropdown = chats.some((item) => item.chat_id === chatId.trim()) ? chatId.trim() : "";

  return (
    <article className={styles.integration}>
      <header className={styles.integrationHeader}>
        <img className={styles.brandMark} src={feishuLogo} alt="" width={22} height={22} decoding="async" />
        <div>
          <span>OPTIONAL NOTIFICATIONS</span>
          <h2>Feishu / Lark</h2>
          <p>Direct Open API app credentials and chat session binding for project report and audit notifications.</p>
        </div>
        <Status value={feishu.status} />
      </header>

      <div className={styles.ledger}>
        <div>
          <span>App</span>
          <strong>
            {feishu.app_id ? `${feishu.bot_name || "Connected app"} · ${feishu.app_id}` : "Not connected"}
          </strong>
        </div>
        <div>
          <span>Bound session</span>
          <strong>{feishu.chat_name || feishu.chat_id || "Not bound"}</strong>
        </div>
        <div>
          <span>Secret visibility</span>
          <strong>Write only</strong>
        </div>
      </div>

      <details className={styles.guide} open={!feishu.configured}>
        <summary>Setup guide · App ID, App Secret, and Session ID</summary>
        <ol className={styles.guideSteps}>
          <li>
            Create an internal app in{" "}
            <a href="https://open.feishu.cn/app" target="_blank" rel="noreferrer">
              Feishu Open Platform <ExternalLink aria-hidden="true" size={12} />
            </a>{" "}
            (or{" "}
            <a href="https://open.larksuite.com/app" target="_blank" rel="noreferrer">
              Lark Developer Console <ExternalLink aria-hidden="true" size={12} />
            </a>
            ).
          </li>
          <li>
            Enable <strong>Bot</strong>, add permission scopes <code>im:message:send_as_bot</code> (required) and{" "}
            <code>im:chat:readonly</code> (optional, to auto-list group chats), then publish a version.
          </li>
          <li>
            Paste your <strong>App ID</strong> (<code>cli_...</code>) and <strong>App Secret</strong> below, add the bot to your target group, and pick the group in step 2 (or paste <code>oc_...</code> / <code>ou_...</code>).
          </li>
        </ol>
      </details>

      <form className={`${styles.configuration} ${styles.shopifyConfiguration}`} onSubmit={submitCredentials}>
        <div className={styles.twoFields}>
          <label className={styles.field}>
            <span>App ID</span>
            <input
              aria-label="App ID"
              type="text"
              value={appId}
              onChange={(event) => setAppId(event.target.value)}
              placeholder="cli_a1b2c3d4e5f6..."
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              disabled={Boolean(busy)}
              required
            />
            <small>
              {invalidAppIdPrefix
                ? "Feishu internal App IDs normally start with cli_."
                : "Found on your app's Credentials & Basic Info page."}
            </small>
          </label>
          <label className={styles.field}>
            <span>{feishu.configured ? "Replace App Secret" : "App Secret"}</span>
            <input
              aria-label="App Secret"
              type="password"
              value={appSecret}
              onChange={(event) => setAppSecret(event.target.value)}
              placeholder={feishu.configured ? "Enter a new App Secret to rotate" : "Enter App Secret"}
              autoComplete="new-password"
              spellCheck={false}
              disabled={Boolean(busy)}
              required
            />
            <small>Write-only; stored with 0600 permissions inside this project runtime.</small>
          </label>
        </div>

        <details className={styles.advancedToggle}>
          <summary>Endpoint region ({domain === "lark" ? "Lark International" : "Feishu China"})</summary>
          <label className={styles.field}>
            <span>API endpoint region</span>
            <select
              aria-label="Endpoint region"
              value={domain}
              onChange={(event) => setDomain(event.target.value as "feishu" | "lark")}
              disabled={Boolean(busy)}
            >
              <option value="feishu">Feishu China (open.feishu.cn)</option>
              <option value="lark">Lark International (open.larksuite.com)</option>
            </select>
          </label>
        </details>

        <div className={styles.actions}>
          <button
            className={styles.primary}
            type="submit"
            disabled={!appId.trim() || !appSecret.trim() || Boolean(busy)}
          >
            <KeyRound aria-hidden="true" size={16} />
            {busy === "feishu-save" ? "Verifying" : feishu.configured ? "Replace credentials" : "Verify and connect"}
          </button>
          <button
            type="button"
            disabled={!feishu.configured || Boolean(busy)}
            onClick={() => void onVerifyConnection()}
          >
            <RefreshCw aria-hidden="true" size={15} />
            {busy === "feishu-verify" ? "Verifying" : "Verify connection"}
          </button>
          {feishu.removable ? (
            <button
              className={styles.danger}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => {
                if (confirmAction("Remove this project's Feishu app credentials?")) {
                  void onDeleteCredentials();
                }
              }}
            >
              <Trash2 aria-hidden="true" size={15} />
              Remove credentials
            </button>
          ) : null}
        </div>
      </form>

      {feishu.configured ? (
        <section className={styles.panel} aria-label="Feishu session binding">
          <div className={styles.panelHeading}>
            <Link2 aria-hidden="true" size={16} />
            <div>
              <h3>Session / Chat ID binding</h3>
              <p>Pick a group chat the bot belongs to, or paste a Chat ID (<code>oc_...</code>) or User Open ID (<code>ou_...</code>).</p>
            </div>
          </div>

          {chatsWarning ? (
            <div className={styles.inlineNotice} data-tone="info" role="status">
              <span>{chatsWarning}</span>
            </div>
          ) : null}

          <div className={styles.propertyRow}>
            <label className={styles.field}>
              <span>Bot group chats</span>
              <select
                aria-label="Discovered group chat"
                value={selectedFromDropdown}
                onChange={(event) => {
                  const chosen = chats.find((item) => item.chat_id === event.target.value);
                  if (chosen) {
                    setChatId(chosen.chat_id);
                    setChatName(chosen.name);
                  }
                }}
                disabled={Boolean(busy) || chats.length === 0}
              >
                <option value="">
                  {chats.length ? "Select a discovered group chat…" : "No discovered group chats (or enter ID below)"}
                </option>
                {chats.map((chat) => (
                  <option key={chat.chat_id} value={chat.chat_id}>
                    {chat.name} ({chat.chat_id})
                  </option>
                ))}
              </select>
            </label>
            <button type="button" disabled={Boolean(busy)} onClick={() => void refreshChats()}>
              <RefreshCw aria-hidden="true" size={14} />
              Refresh chats
            </button>
          </div>

          <div className={styles.twoFields}>
            <label className={styles.field}>
              <span>Session ID</span>
              <input
                aria-label="Session ID"
                type="text"
                value={chatId}
                onChange={(event) => setChatId(event.target.value)}
                placeholder="oc_... or ou_..."
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                disabled={Boolean(busy)}
              />
              <small>
                {targetType
                  ? `Detected target: ${targetType}`
                  : "Enter an oc_... (group/P2P chat_id) or ou_... (user open_id)."}
              </small>
            </label>
            <label className={styles.field}>
              <span>Session label (optional)</span>
              <input
                aria-label="Session label"
                type="text"
                value={chatName}
                onChange={(event) => setChatName(event.target.value)}
                placeholder="SEO Review Group"
                disabled={Boolean(busy)}
              />
              <small>Auto-filled when picked from the bot chat list.</small>
            </label>
          </div>

          <div className={styles.actions}>
            <button
              className={styles.primary}
              type="button"
              disabled={!targetType || Boolean(busy)}
              onClick={() => void onBindChat(chatId.trim(), chatName.trim())}
            >
              {busy === "feishu-bind" ? "Saving" : feishu.chat_id ? "Update session" : "Bind session"}
            </button>
            {feishu.chat_id ? (
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => void onUnbindChat()}
              >
                <Unlink aria-hidden="true" size={14} />
                Disconnect session
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {testResult ? (
        <div className={styles.inlineNotice} data-tone="success" role="status">
          <Check aria-hidden="true" size={15} />
          <span>Test message delivered (message ID: {testResult.message_id}).</span>
        </div>
      ) : null}

      {feishu.configured ? (
        <div className={styles.collectRow}>
          <div>
            <Send aria-hidden="true" size={18} />
            <span>
              <strong>Test session delivery</strong>
              <small>Send a single connectivity confirmation post to the bound Feishu session.</small>
            </span>
          </div>
          <button
            className={styles.primary}
            type="button"
            disabled={feishu.status !== "ready" || Boolean(busy)}
            onClick={() => void sendTest()}
          >
            {busy === "feishu-test" ? "Sending" : "Send test message"}
          </button>
        </div>
      ) : null}
    </article>
  );
}
