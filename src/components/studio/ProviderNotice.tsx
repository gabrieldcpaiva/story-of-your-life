import type { ProviderStatus } from "@/lib/story/types";

interface ProviderNoticeProps {
  provider: ProviderStatus | null;
  checked: boolean;
  online: boolean;
}

/** Always tells the user whether text comes from the demo writer or a live model. */
export function ProviderNotice({ provider, checked, online }: ProviderNoticeProps) {
  if (!online) {
    return (
      <div className="banner banner-error" role="status">
        <span className="badge">Offline</span>
        <span>
          You&apos;re offline. Your drafts stay in this browser, but generation needs a connection.
        </span>
      </div>
    );
  }
  if (!checked) {
    return (
      <div className="banner banner-neutral" role="status">
        Checking which writer the server is using…
      </div>
    );
  }
  if (!provider) {
    return (
      <div className="banner banner-error" role="status">
        <span className="badge">Unknown</span>
        <span>
          Couldn&apos;t reach the server&apos;s status endpoint. Generation may fail until the
          connection is restored.
        </span>
      </div>
    );
  }
  if (!provider.live) {
    return (
      <div className="banner banner-demo" role="status">
        <span className="badge badge-demo">Demo mode</span>
        <span>
          Stories are written by a built-in template writer, <strong>not a live AI model</strong>.
          Demo text is labelled wherever it appears. To use a live model, see “Configuration” in the
          README.
        </span>
      </div>
    );
  }
  if (!provider.configured) {
    return (
      <div className="banner banner-error" role="status">
        <span className="badge">Not configured</span>
        <span>{provider.message}</span>
      </div>
    );
  }
  return (
    <div className="banner banner-live" role="status">
      <span className="badge badge-live">Live model</span>
      <span>
        Writing with {provider.label}
        {provider.model ? ` (${provider.model})` : ""}.
      </span>
    </div>
  );
}
