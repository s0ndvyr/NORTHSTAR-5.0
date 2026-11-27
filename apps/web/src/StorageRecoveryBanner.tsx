import type { UnreadableReason } from "./domain/academic-repository";

export function StorageRecoveryBanner({ reason, message, onDownload, onRetry, onStartFresh }: { reason: UnreadableReason; message: string; onDownload: () => void; onRetry: () => void; onStartFresh: () => void }) {
  const why = reason === "malformed-json" ? "The saved text is damaged or was cut off." : reason === "unsupported-version" ? "It was saved by a different version of NORTHSTAR than this one." : "Its structure does not match what this version expects.";
  return <section className="recovery-banner" role="alert" aria-labelledby="recovery-title">
    <div>
      <b id="recovery-title">Your saved academic data could not be loaded</b>
      <span>{why} NORTHSTAR has not changed or deleted it. You are looking at a temporary demo workspace, and changes made here are not saved.</span>
      <span>Download a copy of the original first. You can then try loading again (for example after updating the app) or start a fresh workspace; the original stays in this browser's recovery store until you remove it.</span>
      {message && <span role="status">{message}</span>}
    </div>
    <div className="recovery-actions">
      <button className="primary-action" onClick={onDownload}>Download original data</button>
      <button className="quiet-action" onClick={onRetry}>Try loading again</button>
      <button className="quiet-action" onClick={onStartFresh}>Start a fresh workspace</button>
    </div>
  </section>;
}
