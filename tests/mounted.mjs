import { act } from "react";
import { createRoot } from "react-dom/client";

/**
 * Render one generated case and release portals and effects even on failure.
 * @param {import("react").ReactNode} element
 * @param {Function} check
 * @returns {Promise<void>}
 */
export async function mounted(element, check) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  try {
    await act(async () => root.render(element));
    await check(host, root);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
}
