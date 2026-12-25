import { getRelayConfigStatus } from "@/lib/config";
import { logOperational } from "@/lib/log";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={ok ? styles.pillOk : styles.pillWarn}>
      {ok ? "Configured" : "Not configured"}
      <span className={styles.srOnly}>{label}</span>
    </span>
  );
}

export default function Home() {
  const configured = getRelayConfigStatus();
  const ready = configured.dialpadSecret && configured.grokBearerToken;
  logOperational("/", 200);

  return (
    <div className={styles.page}>
      <main className={styles.card}>
        <p className={styles.kicker}>ChiroDuo</p>
        <h1>ChiroDuo Dialpad Webhook Relay</h1>
        <p className={styles.lead}>
          This service verifies Dialpad webhook signatures and forwards decoded
          events to the Grok Bot routine webhook. It stores no call, SMS, or
          patient data.
        </p>

        <dl className={styles.list}>
          <div className={styles.row}>
            <dt>Service health</dt>
            <dd>
              <span className={ready ? styles.pillOk : styles.pillWarn}>
                {ready ? "Ready" : "Waiting for secrets"}
              </span>
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Dialpad webhook secret</dt>
            <dd>
              <StatusPill ok={configured.dialpadSecret} label="Dialpad webhook secret" />
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Grok Bot bearer token</dt>
            <dd>
              <StatusPill
                ok={configured.grokBearerToken}
                label="Grok Bot bearer token"
              />
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Webhook path</dt>
            <dd>
              <code>POST /webhook/dialpad</code>
            </dd>
          </div>
          <div className={styles.row}>
            <dt>Health check</dt>
            <dd>
              <code>GET /health</code>
            </dd>
          </div>
        </dl>
      </main>
    </div>
  );
}
