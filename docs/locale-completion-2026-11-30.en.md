# Chinese localization completion: 2026-11-30

This batch extends existing localization with conversation counts and MCP configuration component descriptions, copy feedback and accessible labels. Technical tool names remain unchanged. Source: `3d633d5`.

Build and type checks passed. A real desktop browser showed the Chinese conversation count, draft empty state and accessible controls. The 390×844 mobile layout passed; the total remains hidden on mobile by the existing design. The MCP component is not mounted: its source and compilation were checked, without enabling MCP or AI drafts.

Independent review passed before deployment to the existing Worker. Release checks bind source bytes, build digest, the staged UUID, live baseline and all bindings. Existing routing, notifications, acknowledgements and order services were preserved. Deployment readback showed 100%. The production browser session had expired and returned to Access; this is not claimed as authenticated visual acceptance.

The development fixture initially encountered duplicate React instances during dependency optimization. Isolating the cache and reloading after optimization resolved the local regression. Production dependencies and authentication were not weakened.

This record does not claim hosted replacement-mail acceptance for individual business sites. Production domains, personal addresses, credentials and entry URLs are omitted.
