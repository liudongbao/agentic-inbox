# Hosted replacement-mail acceptance: lessons

## Separate prerequisites from real evidence

When no real order exists, use isolated no-charge test orders and label simulated payment/original-bounce prerequisites. Verify real submission, actual inbox receipt, exact file bytes, native download authorization and provider delivery events separately. A synthetic bounce or a Gmail receipt does not establish a genuine platform event or a naturally occurring production payment.

## Correlate by message ID

Cloudflare event subjects can retain RFC 2047 MIME encoding while Gmail displays decoded text. Exact comparison with display text can discard a valid event. Use the provider message ID, original recipient and trusted event source for state correlation. If submission persistence is pending, retry rather than acknowledge an uncorrelated event.

## Never automatically resend an unknown outcome

Keep an uncertain provider submission unknown for manual reconciliation, including after a provider rollback. Keep permanent replacement claims outside scheduler retries. Revalidate payment/refund/dispute authority, file integrity, expiry, mail switches and the lock before sending. A tracking read should not mutate payment state.

## Temporary event bridges and cleanup

A sending resource cannot have a second simultaneous subscription. If a controlled bridge is necessary, save the original configuration and forward the unchanged event to its original queue before acknowledging. Preserve event IDs for native deduplication. Use retries and a dedicated dead-letter queue for forwarding failures.

Restore each original destination independently and read it back. Observe both temporary queues empty twice before cleanup. Delete only exact newly created resources and synthetic object keys. Stop safely on dependency or permission failures; never force-delete production dependencies or revoke shared credentials.

## Releases and mobile checks

Bind the reviewed source, build digest, staged candidate and live version, preserving all existing bindings. Activate dependency services before callers; read back database primary/unique constraints. Check translated UI through real desktop and mobile tasks. Unmounted components get source/build validation only; an expired login is not authenticated production visual acceptance.

Public examples omit real business domains, addresses, entry URLs, account identifiers, raw orders and private capability links. Business release and receipt details belong in the private operations repository.
