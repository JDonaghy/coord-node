import { NoNativeBackendError } from "@quadraui/node";
import { createApp } from "./app.ts";
import { BoardClient } from "./core/board_client.ts";
import { MetricsClient } from "./core/metrics_client.ts";
import { ReportClient } from "./core/report_client.ts";
import { startClock, startMetricsPolling, startPolling } from "./core/poller.ts";
import { parseArgs } from "./host/env.ts";

/**
 * `node src/main.ts [--mock] [--gui] [--url URL] [--token T]`.
 * `--mock` serves the fixture board from a local server (tests/mock_server.ts).
 * Default is the terminal UI; `--gui` opens a native window.
 */
async function main(): Promise<void> {
  const config = parseArgs(process.argv.slice(2));
  let url = config.url;
  if (config.mock) {
    const { startMockServer } = await import("../tests/mock_server.ts");
    // unref'd: RunHandle has no completion promise/quit hook (see docs/parity), so nothing but
    // the run loop may keep the process alive, otherwise quitting the UI would hang.
    const mock = await startMockServer({ unref: true });
    url = mock.url;
  }
  const { app, store } = createApp({ title: "coord-node", reports: new ReportClient({ baseUrl: url, token: config.token }) });
  startPolling(new BoardClient({ baseUrl: url, token: config.token }), store, 5000);
  startMetricsPolling(new MetricsClient({ baseUrl: url, token: config.token }), store, 10_000, {
    isActive: () => store.getState().shell.activePanel === "panel:machines",
  });
  startClock(store);
  try {
    if (config.gui) app.runNative("coord-node");
    else app.runTui();
  } catch (error) {
    if (error instanceof NoNativeBackendError) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error(`coord-node: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
